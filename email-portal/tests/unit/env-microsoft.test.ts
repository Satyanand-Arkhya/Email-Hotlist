import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { EnvError, parseEnv } from "@/server/env-schema";

const base = {
  NODE_ENV: "development",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db",
  REDIS_URL: "redis://:p@127.0.0.1:6379",
  CODE_HMAC_KEY: randomBytes(32).toString("base64url"), // made at run time: no secret-like text in the code
  EMAIL_PROVIDER: "smtp",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  MAIL_SYSTEM_FROM: "Portal <no-reply@portal.test>",
};
const ms = {
  ...base,
  SMTP_HOST: "smtp.office365.com",
  SMTP_PORT: "587",
  SMTP_USER: "alerts@arkhyatech.com",
  SMTP_AUTH: "oauth2-microsoft",
  MS_TENANT_ID: "11111111-2222-3333-4444-555555555555",
  MS_CLIENT_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  MS_CLIENT_SECRET: "client-secret-value-123456",
};
const prod = {
  NODE_ENV: "production",
  APP_URL: "https://portal.arkhyatech.com",
  TRUSTED_PROXY_HOPS: "1",
  MAIL_SYSTEM_FROM: "Arkhya Tech Email Portal <alerts@arkhyatech.com>",
};

function problems(raw: Record<string, string | undefined>): string {
  try {
    parseEnv(raw);
    return "";
  } catch (e) {
    if (e instanceof EnvError) return e.problems.join("\n");
    throw e;
  }
}

describe("Microsoft 365 and test-sending settings", () => {
  it("SEC-060 OAuth settings for Microsoft 365 are accepted (tenant as ID or domain), also in production on 587", () => {
    expect(problems(ms)).toBe("");
    expect(problems({ ...ms, MS_TENANT_ID: "arkhyatech.onmicrosoft.com" })).toBe("");
    expect(problems({ ...ms, ...prod })).toBe("");
  });

  it("SEC-061 OAuth needs the mailbox, a real tenant, client ID and secret, and a remote server", () => {
    const p = (over: Record<string, string | undefined>) => problems({ ...ms, ...over });
    expect(p({ SMTP_USER: undefined })).toMatch(/SMTP_USER/);
    for (const t of [undefined, "evil.com/x?", "a", "../common", "x y.com", "tenant.com#frag"])
      expect(p({ MS_TENANT_ID: t }), String(t)).toMatch(/MS_TENANT_ID/);
    for (const c of [undefined, "not-a-guid", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee"])
      expect(p({ MS_CLIENT_ID: c }), String(c)).toMatch(/MS_CLIENT_ID/);
    expect(p({ MS_CLIENT_SECRET: "short" })).toMatch(/MS_CLIENT_SECRET/);
    expect(p({ SMTP_HOST: "127.0.0.1" })).toMatch(/SMTP_HOST/);
    expect(p({ SMTP_AUTH: "basic" })).toMatch(/SMTP_AUTH/);
  });

  it("SEC-062 password sign-in needs the password; production remote SMTP needs a sign-in and TLS (465) or STARTTLS (587)", () => {
    const pw = { ...ms, SMTP_AUTH: "password", SMTP_PASSWORD: "app-password-value" };
    expect(problems({ ...pw, ...prod })).toBe("");
    expect(problems({ ...pw, SMTP_PASSWORD: undefined })).toMatch(/SMTP_PASSWORD/);
    expect(problems({ ...pw, ...prod, SMTP_USER: undefined, SMTP_PASSWORD: undefined })).toMatch(/SMTP_USER/);
    expect(problems({ ...pw, ...prod, SMTP_PORT: "25" })).toMatch(/SMTP_SECURE/);
    expect(problems({ ...pw, ...prod, SMTP_PORT: "465", SMTP_SECURE: "true" })).toBe("");
  });

  it("SEC-063 per-minute rate and test-mode settings are checked", () => {
    expect(parseEnv({ ...base, SEND_RATE_PER_MINUTE: "25" }).SEND_RATE_PER_MINUTE).toBe(25);
    for (const v of ["0", "-1", "2.5", "abc", "60001"])
      expect(problems({ ...base, SEND_RATE_PER_MINUTE: v }), v).toMatch(/SEND_RATE_PER_MINUTE/);
    const t = parseEnv({
      ...base,
      SEND_TEST_ALLOWLIST: "a@arkhyatech.com, @arkhyatech.com",
      SEND_TEST_MAX_RECIPIENTS: "4",
    });
    expect(t.SEND_TEST_MAX_RECIPIENTS).toBe(4);
    expect(problems({ ...base, SEND_TEST_ALLOWLIST: "a@arkhyatech.com, everyone" })).toMatch(/SEND_TEST_ALLOWLIST/);
    for (const v of ["0", "-4", "x"])
      expect(problems({ ...base, SEND_TEST_MAX_RECIPIENTS: v }), v).toMatch(/SEND_TEST_MAX_RECIPIENTS/);
  });

  it("SEC-064 the Microsoft client secret is never repeated in an error", () => {
    expect(problems({ ...ms, MS_CLIENT_ID: "bad" })).not.toContain("client-secret-value");
  });
});
