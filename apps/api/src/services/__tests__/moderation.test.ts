import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { checkLocalModeration, moderateChatMessage } from "../moderation";
import { checkMemoryRateLimit, resetMemoryRateLimiter } from "../rateLimiter";

describe("chat moderation (local guardrail)", () => {
  const originalModerationKey = env.MODERATION_API_KEY;
  const originalOpenAiKey = env.OPENAI_API_KEY;

  afterEach(() => {
    env.MODERATION_API_KEY = originalModerationKey;
    env.OPENAI_API_KEY = originalOpenAiKey;
    vi.unstubAllGlobals();
  });

  it("allows friendly cricket banter", () => {
    expect(checkLocalModeration("What a cover drive from Kohli!").allowed).toBe(true);
    expect(checkLocalModeration("India needs 12 off 6, intense!").allowed).toBe(true);
  });

  it("blocks abusive, threatening, and profane messages", () => {
    expect(checkLocalModeration("You are an idiot").allowed).toBe(false);
    expect(checkLocalModeration("go die already").allowed).toBe(false);
    expect(checkLocalModeration("stop playing you fucking noob").allowed).toBe(false);
  });

  it("applies the local filter when no moderation key is configured", async () => {
    env.MODERATION_API_KEY = undefined;
    env.OPENAI_API_KEY = undefined;

    await expect(moderateChatMessage("What a great over!")).resolves.toMatchObject({
      allowed: true,
      source: "fallback_allow",
    });
  });

  it("uses the local filter when the moderation provider times out", async () => {
    env.MODERATION_API_KEY = "test-openai-key";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network unavailable")));

    await expect(moderateChatMessage("What a great over!")).resolves.toMatchObject({
      allowed: true,
      source: "fallback_allow",
    });
  });

  it("blocks provider-flagged messages", async () => {
    env.MODERATION_API_KEY = "test-openai-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ flagged: true }] }),
    }));

    await expect(moderateChatMessage("A harmful message")).resolves.toMatchObject({
      allowed: false,
      source: "openai",
    });
  });

  it("blocks excessive links and overlong messages locally", () => {
    expect(checkLocalModeration("https://a.example https://b.example").allowed).toBe(false);
    expect(checkLocalModeration("x".repeat(301)).allowed).toBe(false);
  });
});

describe("chat sliding-window rate limiter", () => {
  beforeEach(() => {
    resetMemoryRateLimiter();
  });

  it("allows one message and blocks another within two seconds", () => {
    const start = 1_000_000;
    const accepted = checkMemoryRateLimit("user-1", 1, 2_000, start);
    expect(accepted.allowed).toBe(true);
    const blocked = checkMemoryRateLimit("user-1", 1, 2_000, start + 1_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    const allowedAgain = checkMemoryRateLimit("user-1", 1, 2_000, start + 2_100);
    expect(allowedAgain.allowed).toBe(true);
  });

  it("allows five messages in ten seconds and blocks a sixth", () => {
    const start = 2_000_000;
    for (let i = 0; i < 5; i += 1) {
      expect(checkMemoryRateLimit("chat-user", 5, 10_000, start + i * 100).allowed).toBe(true);
    }
    expect(checkMemoryRateLimit("chat-user", 5, 10_000, start + 500).allowed).toBe(false);
  });
});
