import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { ApiError } from "@/server/http/errors";
import { LIMITS, consume, reset } from "@/server/rate-limit";
import { GET as health } from "@/app/api/health/route";

const key = () => `someone.${randomBytes(4).toString("hex")}@portal.test`;

describe("rate limits (Redis)", () => {
  it("SEC-041a the limit allows exactly N attempts, then 429 with Retry-After", async () => {
    const k = key();
    for (let i = 0; i < LIMITS.loginPerEmail.points; i++) await consume("loginPerEmail", k);
    const err = await consume("loginPerEmail", k).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(429);
    expect((err as ApiError).message).toBe("Too many attempts. Try again in a few minutes.");
    expect((err as ApiError).retryAfterSeconds).toBeGreaterThan(0);
  });

  it("SEC-041b counts per email are case-insensitive (can't dodge by changing case)", async () => {
    const k = key();
    for (let i = 0; i < LIMITS.loginPerEmail.points; i++) {
      await consume("loginPerEmail", i % 2 ? k.toUpperCase() : k);
    }
    await expect(consume("loginPerEmail", k)).rejects.toBeInstanceOf(ApiError);
  });

  it("SEC-041c limits are separate per key and per limit; reset clears a key", async () => {
    const [a, b] = [key(), key()];
    for (let i = 0; i < LIMITS.resendPerEmail.points; i++) await consume("resendPerEmail", a);
    await expect(consume("resendPerEmail", a)).rejects.toBeInstanceOf(ApiError);
    await consume("resendPerEmail", b);
    await consume("forgotPerEmail", a);
    await reset("resendPerEmail", a);
    await consume("resendPerEmail", a);
  });
});

describe("health check", () => {
  it("INFRA-030 reports ok when the database and Redis answer, with no details", async () => {
    const res = await health(new NextRequest("http://localhost:3000/api/health"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
