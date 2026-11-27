import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clientIp } from "@/server/http/client-ip";
import { isSameOriginRequest } from "@/server/http/origin";
import { listQuery } from "@/server/http/list-query";
import { EnvError, parseEnv } from "@/server/env-schema";

const H = (h: Record<string, string>) => new Headers(h);

describe("client IP", () => {
  it("SEC-060a behind one proxy, uses the address the proxy added and ignores what the client wrote", () => {
    expect(clientIp(H({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }), 1)).toBe("1.2.3.4");
    expect(clientIp(H({ "x-forwarded-for": "6.6.6.6, 7.7.7.7, 1.2.3.4" }), 1)).toBe("1.2.3.4");
  });
  it("SEC-060b behind two proxies, takes the second from the right", () => {
    expect(clientIp(H({ "x-forwarded-for": "6.6.6.6, 1.2.3.4, 10.0.0.2" }), 2)).toBe("1.2.3.4");
  });
  it("SEC-060c garbage, missing header or too few entries give 'unknown'", () => {
    expect(clientIp(H({ "x-forwarded-for": "not-an-ip" }), 1)).toBe("unknown");
    expect(clientIp(H({}), 1)).toBe("unknown");
    expect(clientIp(H({ "x-forwarded-for": "1.2.3.4" }), 2)).toBe("unknown");
  });
  it("SEC-060d IPv4-mapped IPv6 is shown as IPv4; IPv6 kept", () => {
    expect(clientIp(H({ "x-forwarded-for": "::ffff:1.2.3.4" }), 0)).toBe("1.2.3.4");
    expect(clientIp(H({ "x-forwarded-for": "2001:db8::1" }), 0)).toBe("2001:db8::1");
  });
});

describe("same-site check for changing requests", () => {
  const app = "https://portal.test";
  it("SEC-011a same origin passes", () => {
    expect(isSameOriginRequest(H({ origin: "https://portal.test", "sec-fetch-site": "same-origin" }), app)).toBe(true);
  });
  it("SEC-011b foreign origin, look-alike origin or other scheme/port is refused", () => {
    expect(isSameOriginRequest(H({ origin: "https://evil.test" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ origin: "https://portal.test.evil.test" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ origin: "http://portal.test" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ origin: "https://portal.test:8443" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ origin: "null" }), app)).toBe(false);
  });
  it("SEC-011c browser says cross-site or same-site → refused even with a matching Origin", () => {
    expect(isSameOriginRequest(H({ origin: app, "sec-fetch-site": "cross-site" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ origin: app, "sec-fetch-site": "same-site" }), app)).toBe(false);
  });
  it("SEC-012 without Origin, Referer must match; with neither the request is refused", () => {
    expect(isSameOriginRequest(H({ referer: "https://portal.test/page" }), app)).toBe(true);
    expect(isSameOriginRequest(H({ referer: "https://evil.test/portal.test" }), app)).toBe(false);
    expect(isSameOriginRequest(H({ referer: "::::" }), app)).toBe(false);
    expect(isSameOriginRequest(H({}), app)).toBe(false);
  });
});

describe("list query parameters (PRD §9.1)", () => {
  const schema = listQuery(["name", "createdAt"] as const, "createdAt");
  it("UI-031a defaults: sort by the default column, newest first, page 1, 10 per page", () => {
    expect(schema.parse({})).toEqual({ sort: "createdAt", order: "desc", page: 1, pageSize: 10 });
  });
  it("UI-025 only whitelisted sort columns are accepted", () => {
    expect(schema.safeParse({ sort: "passwordHash" }).success).toBe(false);
    expect(schema.safeParse({ sort: "1;DROP TABLE x" }).success).toBe(false);
    expect(schema.parse({ sort: "name" }).sort).toBe("name");
  });
  it("UI-026 order must be asc or desc", () => {
    expect(schema.safeParse({ order: "sideways" }).success).toBe(false);
  });
  it("UI-034 pageSize 1–500 whole numbers; page ≥ 1", () => {
    for (const bad of ["0", "501", "-1", "2.5", "abc"]) expect(schema.safeParse({ pageSize: bad }).success).toBe(false);
    for (const bad of ["0", "-3", "x"]) expect(schema.safeParse({ page: bad }).success).toBe(false);
    expect(schema.parse({ pageSize: "500", page: "3" })).toMatchObject({ pageSize: 500, page: 3 });
  });
  it("UI-032a search text is trimmed and limited to 200 characters", () => {
    expect(schema.parse({ q: "  java " }).q).toBe("java");
    expect(schema.safeParse({ q: "x".repeat(201) }).success).toBe(false);
  });
});

describe("production proxy setting", () => {
  const base = {
    NODE_ENV: "production",
    APP_URL: "https://portal.test",
    DATABASE_URL: "postgresql://u:p@db/x",
    REDIS_URL: "redis://:p@r:6379",
    CODE_HMAC_KEY: randomBytes(32).toString("base64url"), // made at run time: no secret-like text in the code
    EMAIL_PROVIDER: "smtp",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "1025",
    MAIL_SYSTEM_FROM: "P <alerts@arkhyatech.com>",
  };
  it("SEC-051l a public production server needs TRUSTED_PROXY_HOPS ≥ 1; localhost builds don't", () => {
    expect(() => parseEnv(base)).toThrow(EnvError);
    expect(() => parseEnv({ ...base, TRUSTED_PROXY_HOPS: "1" })).not.toThrow();
    expect(() => parseEnv({ ...base, APP_URL: "http://localhost:3000" })).not.toThrow();
  });
});
