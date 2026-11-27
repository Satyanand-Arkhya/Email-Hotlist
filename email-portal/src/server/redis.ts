import "server-only";
import Redis from "ioredis";
import { env } from "./env";

/** One shared Redis connection per server process (rate limits; the send queue uses its own). */
const globalForRedis = globalThis as unknown as { redis?: Redis };

export function redis(): Redis {
  globalForRedis.redis ??= new Redis(env().REDIS_URL, {
    // Commands wait briefly while the connection opens, then fail instead of hanging when Redis is down.
    maxRetriesPerRequest: 2,
    connectTimeout: 5_000,
  });
  return globalForRedis.redis;
}
