import { beforeEach, describe, expect, it } from "vitest";
import { checkLocalModeration } from "../moderation";
import { checkMemoryRateLimit, resetMemoryRateLimiter } from "../rateLimiter";

describe("chat moderation (local guardrail)", () => {
  it("allows friendly cricket banter", () => {
    expect(checkLocalModeration("What a cover drive from Kohli!").allowed).toBe(true);
    expect(checkLocalModeration("India needs 12 off 6, intense!").allowed).toBe(true);
  });

  it("blocks abusive, threatening, and profane messages", () => {
    expect(checkLocalModeration("You are an idiot").allowed).toBe(false);
    expect(checkLocalModeration("go die already").allowed).toBe(false);
    expect(checkLocalModeration("stop playing you fucking noob").allowed).toBe(false);
  });
});

describe("chat sliding-window rate limiter", () => {
  beforeEach(() => {
    resetMemoryRateLimiter();
  });

  it("allows 5 messages within 10 seconds and blocks the 6th", () => {
    const start = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      const result = checkMemoryRateLimit("user-1", 5, 10_000, start + i * 500);
      expect(result.allowed).toBe(true);
    }

    const blocked = checkMemoryRateLimit("user-1", 5, 10_000, start + 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    // After the 10-second window passes, user can send again.
    const allowedAgain = checkMemoryRateLimit("user-1", 5, 10_000, start + 10_100);
    expect(allowedAgain.allowed).toBe(true);
  });
});
