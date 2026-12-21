import { env } from "../config/env";

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: "local_rule" | "gemini" | "fallback_allow";
}

// Fast deterministic safety check (runs before LLM and protects when offline/no key).
const BLOCKED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /\b(kill yourself|kys)\b/i, reason: "Self-harm or violent threat detected" },
  { regex: /\b(i will kill|gonna kill|murder you)\b/i, reason: "Violent threat detected" },
  { regex: /\b(idiot|moron|stupid bastard|scumbag)\b/i, reason: "Abusive language detected" },
  { regex: /\b(fuck|fucking|fucker|shithead|asshole|bitch|bastard|slur|cunt|whore)\b/i, reason: "Profanity or abuse detected" },
  { regex: /\b(shut up loser|hate you all|go die)\b/i, reason: "Harassment detected" },
];

export function checkLocalModeration(text: string): ModerationResult {
  const normalized = text.trim();
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(normalized)) {
      return {
        allowed: false,
        reason: rule.reason,
        source: "local_rule",
      };
    }
  }
  return { allowed: true, source: "fallback_allow" };
}

function hasRealGeminiKey(): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith("your-gemini-api-key"));
}

/**
 * Moderates fan chat messages before persistence or broadcast.
 * 1. Instant local rule check blocks obvious abuse/threats/profanity.
 * 2. When GEMINI_API_KEY is configured, calls Gemini Flash for nuanced toxicity checks.
 * 3. Fails safely on LLM timeout/error without crashing chat.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const local = checkLocalModeration(text);
  if (!local.allowed) {
    return local;
  }

  if (!hasRealGeminiKey()) {
    return local;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.GEMINI_MODEL,
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`;

    const prompt = [
      "You are a strict chat moderator for a live cricket fan match centre.",
      "Classify whether the following user message contains hate speech, abuse, harassment, threats, slurs, or severe toxicity.",
      "Friendly cricket banter, cheering, and normal disagreement about players/tactics are ALLOWED.",
      'Respond ONLY with valid JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.',
      `Message: ${JSON.stringify(text)}`,
    ].join("\n");

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      return local;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) return local;

    const parsed = JSON.parse(rawText) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || "Message violates community guidelines",
        source: "gemini",
      };
    }

    return { allowed: true, source: "gemini" };
  } catch {
    // Graceful fallback to local check on timeout/network failure.
    return local;
  } finally {
    clearTimeout(timeout);
  }
}
