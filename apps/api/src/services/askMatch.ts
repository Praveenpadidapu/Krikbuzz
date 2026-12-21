import { env } from "../config/env";
import {
  answerQuestionDeterministically,
  getMatchFactSheet,
  isOutOfScopeQuestion,
  MatchFactSheet,
} from "./matchFacts";

function hasRealGeminiKey(): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith("your-gemini-api-key"));
}

/**
 * Extracts all integer/decimal numeric tokens from text and verifies
 * every number in the LLM response exists in the authoritative fact sheet.
 */
export function responseNumbersGrounded(
  answer: string,
  facts: MatchFactSheet,
): boolean {
  const sourceNumbers = new Set(
    (JSON.stringify(facts).match(/\d+(\.\d+)?/g) ?? []).map((n) => Number(n)),
  );
  // Allow common small structural numbers like "1", "2", "3", "6" if needed only when grounded.
  const answerNumbers = answer.match(/\d+(\.\d+)?/g) ?? [];
  for (const token of answerNumbers) {
    if (!sourceNumbers.has(Number(token))) {
      return false;
    }
  }
  return true;
}

export async function askMatch(
  matchId: string,
  question: string,
): Promise<string | null> {
  const facts = await getMatchFactSheet(matchId);
  if (!facts) return null;

  const trimmed = question.trim();
  if (isOutOfScopeQuestion(trimmed)) {
    return answerQuestionDeterministically(trimmed, facts);
  }

  const deterministicFallback = answerQuestionDeterministically(trimmed, facts);

  if (!hasRealGeminiKey() || facts.totalBallsRecorded === 0) {
    return deterministicFallback;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.GEMINI_MODEL,
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`;

    const prompt = [
      "You are Krikbuzz Live's grounded cricket match assistant.",
      "Answer the user's question using ONLY the JSON match data below.",
      "RULES:",
      "1. NEVER invent, estimate, or round any number that is not explicitly present in the JSON.",
      "2. If the JSON does not contain enough information to answer the question, explicitly say you cannot answer it from the match data.",
      "3. Keep your answer concise (1-3 sentences).",
      `Match Data JSON: ${JSON.stringify(facts)}`,
      `User Question: ${JSON.stringify(trimmed)}`,
    ].join("\n");

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 160,
        },
      }),
    });

    if (!response.ok) return deterministicFallback;

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const answer = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!answer) return deterministicFallback;

    // Anti-hallucination guardrail: reject any answer introducing ungrounded numbers.
    if (!responseNumbersGrounded(answer, facts)) {
      return deterministicFallback;
    }

    return answer;
  } catch {
    return deterministicFallback;
  } finally {
    clearTimeout(timeout);
  }
}
