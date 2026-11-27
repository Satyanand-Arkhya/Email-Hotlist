import { describe, expect, it } from "vitest";
import { buildCsp, newNonce } from "@/server/security/csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(name + " "));

describe("Content-Security-Policy", () => {
  const prod = buildCsp({ nonce: "abc123", isDev: false, https: true });

  it("SEC-031b production scripts need this request's nonce; no unsafe-inline / unsafe-eval", () => {
    expect(directive(prod, "script-src")).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prod).not.toContain("unsafe-eval");
    expect(directive(prod, "script-src")).not.toContain("unsafe-inline");
    expect(directive(prod, "style-src-elem")).toBe("style-src-elem 'self' 'nonce-abc123'");
  });

  it("SEC-032a no framing, no plugins, forms and base URL only to our own site", () => {
    expect(directive(prod, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(prod, "object-src")).toBe("object-src 'none'");
    expect(directive(prod, "form-action")).toBe("form-action 'self'");
    expect(directive(prod, "base-uri")).toBe("base-uri 'self'");
    expect(directive(prod, "default-src")).toBe("default-src 'self'");
  });

  it("SEC-031c images, fonts and network calls stay on our own site (no outside URLs)", () => {
    expect(prod).not.toMatch(/https?:\/\//);
    expect(directive(prod, "connect-src")).toBe("connect-src 'self'");
  });

  it("SEC-031d upgrade-insecure-requests only over HTTPS", () => {
    expect(prod).toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: "n", isDev: false, https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("SEC-031e development relaxations never appear in production", () => {
    const dev = buildCsp({ nonce: "n", isDev: true, https: false });
    expect(dev).toContain("'unsafe-eval'");
    expect(prod).not.toContain("ws:");
  });

  it("SEC-031f nonces are random and 128-bit", () => {
    const set = new Set(Array.from({ length: 500 }, newNonce));
    expect(set.size).toBe(500);
    for (const n of set) expect(Buffer.from(n, "base64")).toHaveLength(16);
  });
});
