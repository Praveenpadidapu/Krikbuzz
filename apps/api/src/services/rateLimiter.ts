import { getRedis } from "../lib/redis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  unavailable?: boolean;
}

const DEFAULT_MAX_MESSAGES = 1;
const DEFAULT_WINDOW_MS = 2_000;

// In-memory sliding window fallback when Redis is unavailable.
const memoryWindows = new Map<string, number[]>();

const REDIS_SLIDING_WINDOW_SCRIPT = `
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[1])
local count = redis.call("ZCARD", KEYS[1])
local limit = tonumber(ARGV[3])
if count >= limit then
  local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
  local retryAfter = tonumber(oldest[2]) + tonumber(ARGV[2]) - tonumber(ARGV[4])
  return {0, 0, math.max(1, retryAfter)}
end
redis.call("ZADD", KEYS[1], ARGV[4], ARGV[5])
redis.call("PEXPIRE", KEYS[1], ARGV[2])
return {1, limit - count - 1, 0}
`;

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

async function checkRateLimit(
  key: string,
  maxMessages: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const cutoff = now - windowMs;
  const redis = getRedis();

  if (redis) {
    try {
      const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
      const result = (await redis.eval(
        REDIS_SLIDING_WINDOW_SCRIPT,
        1,
        key,
        cutoff,
        windowMs,
        maxMessages,
        now,
        member,
      )) as [number | string, number | string, number | string];
      return {
        allowed: Number(result[0]) === 1,
        remaining: Number(result[1]),
        retryAfterMs: Number(result[2]),
      };
    } catch {
      return checkMemoryRateLimit(key, maxMessages, windowMs, now);
    }
  }

  return checkMemoryRateLimit(key, maxMessages, windowMs, now);
}

export function checkChatRateLimit(
  userId: string,
  maxMessages = DEFAULT_MAX_MESSAGES,
  windowMs = DEFAULT_WINDOW_MS,
): Promise<RateLimitResult> {
  return checkRateLimit(`krikbuzz:chat_rl:${userId}`, maxMessages, windowMs);
}

export function checkNamedRateLimit(
  namespace: string,
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  return checkRateLimit(
    `krikbuzz:${namespace}:${key}`,
    maxRequests,
    windowMs,
  );
}
