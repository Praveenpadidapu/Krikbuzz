import Redis from "ioredis";
import { env } from "../config/env";

let redisClient: Redis | null = null;
let redisAvailable = false;
let eventSubscriber: Redis | null = null;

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

const WS_EVENT_CHANNEL = "krikbuzz:ws-events";

export async function publishMatchEvent(event: object): Promise<void> {
  if (!env.REDIS_URL) return;
  const redis = getRedis();
  if (!redis) return;
  await redis.publish(WS_EVENT_CHANNEL, JSON.stringify(event)).catch(() => undefined);
}

export function subscribeMatchEvents(
  listener: (event: Record<string, unknown>) => void,
): () => void {
  if (!env.REDIS_URL) return () => undefined;

  if (!eventSubscriber) {
    eventSubscriber = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 250, 1000);
      },
    });
    eventSubscriber.connect()
      .then(() => eventSubscriber?.subscribe(WS_EVENT_CHANNEL).catch(() => undefined))
      .catch(() => undefined);
  }

  const messageHandler = (_channel: string, message: string) => {
    try {
      listener(JSON.parse(message) as Record<string, unknown>);
    } catch {
      // Ignore malformed cross-instance event frames.
    }
  };

  eventSubscriber.on("message", messageHandler);
  return () => eventSubscriber?.off("message", messageHandler);
}

export async function closeRedis(): Promise<void> {
  if (eventSubscriber) {
    try {
      await eventSubscriber.quit();
    } catch {
      eventSubscriber.disconnect();
    }
    eventSubscriber = null;
  }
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
