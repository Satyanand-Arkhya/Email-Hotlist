import { describe, expect, it } from "vitest";
import { isValidEmail, normaliseEmail } from "@/lib/email-address";

describe("email address basics (PRD §5.2)", () => {
  it("ADM-004 normalises to trimmed lower case", () => {
    expect(normaliseEmail("  Kim.Lee@Portal.TEST ")).toBe("kim.lee@portal.test");
  });

  it("ML-021a accepts ordinary addresses", () => {
    for (const ok of ["a@x.com", "first.last+tag@sub.domain.co.uk", "o'neil@x.io", "a_b-c%d@x-y.com"]) {
      expect(isValidEmail(ok), ok).toBe(true);
    }
  });

  it("ML-027 / ML-029 missing domain ending, missing parts or double @ are refused", () => {
    for (const bad of ["a@x", "@x.com", "a@", "a@@x.com", "a@b@x.com", "ax.com", "a@.com", "a@x.c", "a@x.c0m"]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it("ML-030 dots: not first, not last, not doubled in the part before @; no empty domain labels", () => {
    for (const bad of [".a@x.com", "a.@x.com", "a..b@x.com", "a@x..com", "a@x.com."]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it("ML-031 domain labels can't start or end with a hyphen", () => {
    expect(isValidEmail("a@-x.com")).toBe(false);
    expect(isValidEmail("a@x-.com")).toBe(false);
  });

  it("ML-032 length limits: 64 before @, 63 per label, 254 total", () => {
    expect(isValidEmail("a".repeat(64) + "@x.com")).toBe(true);
    expect(isValidEmail("a".repeat(65) + "@x.com")).toBe(false);
    expect(isValidEmail("a@" + "b".repeat(64) + ".com")).toBe(false);
    expect(isValidEmail("a@" + Array.from({ length: 70 }, () => "abc").join(".") + ".com")).toBe(false);
  });

  it("ML-042 non-ASCII / upper case / spaces are refused (store the normalised form only)", () => {
    for (const bad of ["user@exämple.com", "üser@x.com", "A@x.com", "a b@x.com", "a@x .com"]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it("SEC-061 hostile long input is rejected quickly (no ReDoS)", () => {
    const evil = "a@" + "a.".repeat(5000) + "!";
    const t0 = performance.now();
    expect(isValidEmail(evil)).toBe(false);
    expect(isValidEmail("a".repeat(100_000))).toBe(false);
    expect(performance.now() - t0).toBeLessThan(50);
  });
});
