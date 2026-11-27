import { afterAll, describe, expect, it, vi } from "vitest";

/** Runs with its own module copies pointed at a Redis address where nothing listens. */
describe("rate limits when Redis is down", () => {
  const original = process.env.REDIS_URL;
  afterAll(() => {
    process.env.REDIS_URL = original;
    vi.resetModules();
  });

  it("SEC-041d attempts are refused (fail closed), never allowed through unlimited", async () => {
    vi.resetModules();
    delete (globalThis as { redis?: unknown }).redis;
    process.env.REDIS_URL = "redis://:nopass@127.0.0.1:1"; // port 1: nothing listening
    const { consume } = await import("@/server/rate-limit");
    const { ApiError } = await import("@/server/http/errors");
    const err = await consume("loginPerEmail", "x@portal.test").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ApiError); // not a "limit reached" answer — the request fails outright (→ 500)
    const { redis } = await import("@/server/redis");
    redis().disconnect();
  }, 30_000);
});
