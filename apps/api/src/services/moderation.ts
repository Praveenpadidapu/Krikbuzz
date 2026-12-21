import { env } from "../config/env";
import { z } from "zod";
import { getAppSettings } from "./appSettings";

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: "local_rule" | "openai" | "fallback_allow";
}

// Fast deterministic safety check (runs before LLM and protects when offline/no key).
const BLOCKED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /\b(kill yourself|kys)\b/i, reason: "Self-harm or violent threat detected" },
  { regex: /\b(i will kill|gonna kill|murder you)\b/i, reason: "Violent threat detected" },
  { regex: /\b(idiot|moron|stupid bastard|scumbag|dumbass)\b/i, reason: "Abusive language detected" },
  { regex: /\b(fuck|fucking|fucker|shithead|asshole|bitch|bastard|slur|cunt|whore)\b/i, reason: "Profanity or abuse detected" },
  { regex: /\b(shut up loser|hate you all|go die)\b/i, reason: "Harassment detected" },
  { regex: /\b(click here|free money|buy followers|crypto giveaway|work from home|get rich quick)\b/i, reason: "Spam detected" },
];

export function checkLocalModeration(text: string): ModerationResult {
  const normalized = text.trim();
  if (normalized.length > 300) {
    return { allowed: false, reason: "Messages must be 300 characters or fewer", source: "local_rule" };
  }
  const links = normalized.match(/https?:\/\/|www\./gi) ?? [];
  if (links.length > 1) {
    return { allowed: false, reason: "Messages may contain at most one link", source: "local_rule" };
  }
  if (/(.)\1{9,}/i.test(normalized)) {
    return { allowed: false, reason: "Repeated text looks like spam", source: "local_rule" };
  }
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

/**
 * The local rules always run. A configured OpenAI moderation service may
 * additionally block a message; provider outages fall back to those rules.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const local = checkLocalModeration(text);
  if (!local.allowed) {
    return local;
  }
  const settings = await getAppSettings();
  if (!settings.aiModerationEnabled) return local;

  const apiKey = env.MODERATION_API_KEY?.trim() || env.OPENAI_API_KEY?.trim();
  if (!apiKey) return local;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({ model: "omni-moderation-latest", input: text }),
    });

    if (!response.ok) return local;
    const responseSchema = z.object({
      results: z.array(z.object({ flagged: z.boolean() })).min(1),
    });
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) return local;
    return parsed.data.results[0].flagged
      ? { allowed: false, reason: "Message violates community guidelines", source: "openai" }
      : { allowed: true, source: "openai" };
  } catch {
    return local;
  } finally {
    clearTimeout(timeout);
  }
}
