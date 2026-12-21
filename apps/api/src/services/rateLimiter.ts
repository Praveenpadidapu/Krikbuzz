import { getRedis } from "../lib/redis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

const DEFAULT_MAX_MESSAGES = 5;
const DEFAULT_WINDOW_MS = 10_000;

// In-memory sliding window fallback when Redis is unavailable.
const memoryWindows = new Map<string, number[]>();

export function resetMemoryRateLimiter(): void {
  memoryWindows.clear();
}

export function checkMemoryRateLimit(
  key: string,
  maxMessages = DEFAULT_MAX_MESSAGES,
  windowMs = DEFAULT_WINDOW_MS,
  now = Date.now(),
): RateLimitResult {
  const cutoff = now - windowMs;
  const timestamps = (memoryWindows.get(key) ?? []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxMessages) {
    const oldest = timestamps[0];
    memoryWindows.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(1, oldest + windowMs - now),
    };
  }

  timestamps.push(now);
  memoryWindows.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, maxMessages - timestamps.length),
    retryAfterMs: 0,
  };
}

/**
 * Sliding-window chat rate limiter: 5 messages per 10 seconds per user.
 * Uses Redis sorted set when available; cleanly falls back to in-memory.
 */
export async function checkChatRateLimit(
  userId: string,
  maxMessages = DEFAULT_MAX_MESSAGES,
  windowMs = DEFAULT_WINDOW_MS,
): Promise<RateLimitResult> {
  const key = `krikbuzz:chat_rl:${userId}`;
  const now = Date.now();
  const cutoff = now - windowMs;
  const redis = getRedis();

  if (redis) {
    try {
      const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
      const results = await redis
        .multi()
        .zremrangebyscore(key, "-inf", cutoff)
        .zcard(key)
        .exec();

      const count = Number(results?.[1]?.[1] ?? 0);
      if (count >= maxMessages) {
        const oldestEntries = await redis.zrange(key, 0, 0, "WITHSCORES");
        const oldestTs = oldestEntries.length >= 2 ? Number(oldestEntries[1]) : now;
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(1, oldestTs + windowMs - now),
        };
      }

      await redis
        .multi()
        .zadd(key, now, member)
        .pexpire(key, windowMs)
        .exec();

      return {
        allowed: true,
        remaining: Math.max(0, maxMessages - (count + 1)),
        retryAfterMs: 0,
      };
    } catch {
      // Fall through to in-memory limiter if Redis hiccups mid-request.
    }
  }

  return checkMemoryRateLimit(key, maxMessages, windowMs, now);
}
