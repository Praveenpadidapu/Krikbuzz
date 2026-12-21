import { Ball, ExtraType } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { formatOvers } from "./scoreboard";
import { wsHub } from "../ws/hub";
import { getAppSettings } from "./appSettings";

function hasRealGeminiKey(): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith("your-gemini-api-key"));
}

/**
 * Generates a crisp, strictly factual one-line commentary from ball data alone.
 * Used both as the fallback and when GEMINI_API_KEY is not configured.
 */
export function buildFallbackCommentary(ball: Ball): string {
  const ballLabel = `${ball.overNumber - 1}.${Math.min(6, ball.ballInOver)}`;
  const scoreLabel = `${ball.scoreRuns}/${ball.scoreWickets} (${formatOvers(
    ball.scoreLegalBalls,
  )})`;

  if (ball.isWicket) {
    return `${ballLabel} WICKET! ${ball.bowler} removes ${ball.batter} (${ball.wicketType ?? "out"}). Score: ${scoreLabel}.`;
  }
  if (ball.extraType === ExtraType.wide) {
    return `${ballLabel} Wide from ${ball.bowler}, ${ball.runsExtras} extra run added. Score: ${scoreLabel}.`;
  }
  if (ball.extraType === ExtraType.noball) {
    return `${ballLabel} No-ball from ${ball.bowler}! ${ball.totalRuns} run(s) added. Score: ${scoreLabel}.`;
  }
  if (ball.runsBatter === 6) {
    return `${ballLabel} SIX! ${ball.batter} launches ${ball.bowler} over the ropes. Score: ${scoreLabel}.`;
  }
  if (ball.runsBatter === 4) {
    return `${ballLabel} FOUR! ${ball.batter} finds the boundary off ${ball.bowler}. Score: ${scoreLabel}.`;
  }
  if (ball.totalRuns === 0) {
    return `${ballLabel} Dot ball — tight delivery from ${ball.bowler} to ${ball.batter}. Score: ${scoreLabel}.`;
  }
  return `${ballLabel} ${ball.batter} takes ${ball.totalRuns} run(s) off ${ball.bowler}. Score: ${scoreLabel}.`;
}

export async function generateCommentaryText(ball: Ball): Promise<string> {
  const fallback = buildFallbackCommentary(ball);
  if (!hasRealGeminiKey()) {
    return fallback;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.GEMINI_MODEL,
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`;

    const ballFacts = {
      over: ball.overNumber,
      ballInOver: ball.ballInOver,
      batter: ball.batter,
      bowler: ball.bowler,
      runsBatter: ball.runsBatter,
      runsExtras: ball.runsExtras,
      totalRuns: ball.totalRuns,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      score: `${ball.scoreRuns}/${ball.scoreWickets}`,
      overs: formatOvers(ball.scoreLegalBalls),
    };

    const prompt = [
      "You are a live cricket commentator.",
      "Write EXACTLY ONE energetic, crisp sentence (max 20 words) describing ONLY the ball data provided below.",
      "Do NOT invent player history, stadium atmosphere, weather, speeds, or any number not in the JSON.",
      `Ball data: ${JSON.stringify(ballFacts)}`,
    ].join("\n");

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 60,
        },
      }),
    });

    if (!response.ok) return fallback;

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text
      ?.replace(/\s+/g, " ")
      .trim();

    if (!text) return fallback;
    return text.slice(0, 220);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Non-blocking async commentary pipeline: runs AFTER the ball has already been
 * committed and broadcast to all WebSocket clients.
 */
export async function generateAndBroadcastCommentary(ball: Ball): Promise<void> {
  try {
    const settings = await getAppSettings();
    if (!settings.aiCommentaryEnabled) return;
    const commentary = await generateCommentaryText(ball);
    await prisma.ball.update({
      where: { id: ball.id },
      data: { commentary },
    });

    wsHub.broadcastEvent({
      type: "commentary",
      matchId: ball.matchId,
      seq: ball.seq,
      commentary,
    });
  } catch (err) {
    console.error(`Async commentary error for seq=${ball.seq}:`, err);
  }
}
