import Redis from "ioredis";
import { env } from "../config/env";

let redisClient: Redis | null = null;
let redisAvailable = false;

export function getRedis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (redisClient) return redisAvailable ? redisClient : null;

  redisClient = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: true,
    retryStrategy(times) {
      if (times > 3) return null;
      return Math.min(times * 250, 1000);
    },
  });

  redisClient.on("ready", () => {
    redisAvailable = true;
    console.log("Redis connected.");
  });

  redisClient.on("error", (err) => {
    if (redisAvailable) {
      console.warn("Redis error, falling back to in-memory:", err.message);
    }
    redisAvailable = false;
  });

  redisClient.on("close", () => {
    redisAvailable = false;
  });

  redisClient.connect().catch(() => {
    redisAvailable = false;
  });

  return null;
}

export function isRedisConfigured(): boolean {
  return Boolean(env.REDIS_URL);
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    redisAvailable = false;
  }
}
