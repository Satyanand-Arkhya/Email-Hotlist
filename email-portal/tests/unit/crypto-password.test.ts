import { describe, expect, it } from "vitest";
import { hmacHex, randomCode6, randomToken, safeEqualHex, sha256Hex } from "@/server/crypto";
import {
  PASSWORD_MAX,
  generatePassword,
  hashPassword,
  isAcceptablePassword,
  verifyAgainstDummy,
  verifyPassword,
} from "@/server/auth/password";

describe("crypto helpers", () => {
  it("AUTH-033 sign-in codes are 6 digits, keep leading zeros and are spread evenly", () => {
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 20_000; i++) {
      const c = randomCode6();
      expect(c).toMatch(/^\d{6}$/);
      counts[Number(c[0])]! += 1;
    }
    // Each first digit should appear ~2,000 times; allow wide margin to avoid flaky tests.
    for (const n of counts) expect(n).toBeGreaterThan(1_500);
  });

  it("SEC-059a tokens are 256-bit, URL-safe and unique", () => {
    const set = new Set(Array.from({ length: 1000 }, () => randomToken()));
    expect(set.size).toBe(1000);
    for (const t of set) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("SEC-059b SHA-256 and HMAC give 64 hex chars; HMAC depends on the key", () => {
    expect(sha256Hex("x")).toMatch(/^[0-9a-f]{64}$/);
    expect(hmacHex("k1", "123456")).not.toBe(hmacHex("k2", "123456"));
    expect(hmacHex("k1", "123456")).toBe(hmacHex("k1", "123456"));
  });

  it("SEC-059c constant-time compare: equal, different, wrong length, empty, non-hex", () => {
    const a = sha256Hex("a");
    expect(safeEqualHex(a, a)).toBe(true);
    expect(safeEqualHex(a, sha256Hex("b"))).toBe(false);
    expect(safeEqualHex(a, a.slice(0, 62))).toBe(false);
    expect(safeEqualHex("", "")).toBe(false);
    expect(safeEqualHex("zz", "zz")).toBe(false);
  });
});

describe("passwords", () => {
  it("SEC-057 hashes with Argon2id at OWASP cost; verify accepts only the right password", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, "correct horse battery")).toBe(true);
    expect(await verifyPassword(h, "correct horse batterY")).toBe(false);
  });

  it("SEC-057b the same password hashes differently each time (random salt)", async () => {
    expect(await hashPassword("same password 1")).not.toBe(await hashPassword("same password 1"));
  });

  it("AUTH-063 password rules: at least 10 characters, not only spaces, at most 256", () => {
    expect(isAcceptablePassword("123")).toBe(false);
    expect(isAcceptablePassword("123456789")).toBe(false);
    expect(isAcceptablePassword("          ")).toBe(false);
    expect(isAcceptablePassword("1234567890")).toBe(true);
    expect(isAcceptablePassword("x".repeat(PASSWORD_MAX))).toBe(true);
    expect(isAcceptablePassword("x".repeat(PASSWORD_MAX + 1))).toBe(false);
  });

  it("AUTH-008 / AUTH-063 over-long, empty or malformed input never throws and never verifies", async () => {
    const h = await hashPassword("a valid password");
    expect(await verifyPassword(h, "x".repeat(10_000))).toBe(false);
    expect(await verifyPassword(h, "")).toBe(false);
    expect(await verifyPassword("not-a-hash", "a valid password")).toBe(false);
    await expect(hashPassword("short")).rejects.toThrow();
  });

  it("AUTH-010 dummy verification takes real hashing time and always fails", async () => {
    const t0 = performance.now();
    expect(await verifyAgainstDummy("whatever")).toBe(false);
    expect(await verifyAgainstDummy("")).toBe(false);
    expect(performance.now() - t0).toBeGreaterThan(5);
  });

  it("ADM-011 generated passwords: 20 chars, no look-alike characters, all different", () => {
    const set = new Set(Array.from({ length: 500 }, () => generatePassword()));
    expect(set.size).toBe(500);
    for (const p of set) {
      expect(p).toHaveLength(20);
      expect(p).not.toMatch(/[01OIl]/);
      expect(isAcceptablePassword(p)).toBe(true);
    }
  });
});
