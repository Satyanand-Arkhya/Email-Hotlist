import "server-only";
import { RateLimiterRedis, RateLimiterRes } from "rate-limiter-flexible";
import { redis } from "./redis";
import { tooManyAttempts } from "./http/errors";

/**
 * Limits on sign-in and recovery (PRD §5.1, AUTH-011/012/034/066, SEC-041).
 * Counted per email address (protects one account even if the attacker changes IP) and per IP address.
 * Kept in Redis so every server process shares the same counts.
 */
export const LIMITS = {
  loginPerEmail: { points: 5, duration: 15 * 60 },
  loginPerIp: { points: 20, duration: 15 * 60 },
  verifyPerIp: { points: 30, duration: 15 * 60 },
  resendPerEmail: { points: 3, duration: 10 * 60 },
  forgotPerEmail: { points: 3, duration: 60 * 60 },
  forgotPerIp: { points: 10, duration: 60 * 60 },
} as const;

export type LimitName = keyof typeof LIMITS;

const limiters = new Map<LimitName, RateLimiterRedis>();

function limiter(name: LimitName): RateLimiterRedis {
  let l = limiters.get(name);
  if (!l) {
    l = new RateLimiterRedis({ storeClient: redis(), keyPrefix: `rl:${name}`, ...LIMITS[name] });
    limiters.set(name, l);
  }
  return l;
}

/**
 * Uses one attempt for `key` under `name`. Throws a 429 error when the limit is reached.
 * If Redis can't be reached the request is refused too (fail closed), so limits can't be bypassed.
 */
export async function consume(name: LimitName, key: string): Promise<void> {
  try {
    await limiter(name).consume(key.toLowerCase());
  } catch (e) {
    if (e instanceof RateLimiterRes) throw tooManyAttempts(e.msBeforeNext / 1000);
    throw e;
  }
}

/** Clears the count for `key` (for example after a successful sign-in). */
export async function reset(name: LimitName, key: string): Promise<void> {
  await limiter(name).delete(key.toLowerCase());
}
