import { describe, expect, it } from "vitest";
import { EnvError, parseEnv } from "@/server/env-schema";

const strong = "kQ9x2Lr7Vt4mZp8Ns1Bw6Yh3Jc5Fd0Ga"; // 32 chars, random-looking
const valid = {
  NODE_ENV: "development",
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db",
  REDIS_URL: "redis://:p@127.0.0.1:6379",
  CODE_HMAC_KEY: strong,
  EMAIL_PROVIDER: "smtp",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  MAIL_SYSTEM_FROM: "Portal <no-reply@portal.test>",
};

function problems(raw: Record<string, string | undefined>): string[] {
  try {
    parseEnv(raw);
    return [];
  } catch (e) {
    if (e instanceof EnvError) return e.problems;
    throw e;
  }
}

describe("environment settings (PRD 9.2, Project Plan 0.11)", () => {
  it("SEC-051a accepts a complete, strong configuration and applies defaults", () => {
    const env = parseEnv(valid);
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.SMTP_SECURE).toBe(false);
    expect(env.UPLOAD_MAX_MB).toBe(20);
    expect(env.TRUSTED_PROXY_HOPS).toBe(0);
  });

  it("SEC-051b refuses to start when a required secret is missing", () => {
    expect(problems({ ...valid, CODE_HMAC_KEY: undefined }).join()).toMatch(/CODE_HMAC_KEY/);
  });

  it("SEC-051c treats an empty value (KEY=) as missing", () => {
    expect(problems({ ...valid, CODE_HMAC_KEY: "" }).join()).toMatch(/CODE_HMAC_KEY/);
  });

  it("SEC-051d refuses a short secret", () => {
    expect(problems({ ...valid, CODE_HMAC_KEY: "short-key" }).join()).toMatch(/at least 32/);
  });

  it("SEC-051e refuses placeholder-looking secrets", () => {
    for (const bad of [
      "changeme-changeme-changeme-changeme",
      "my-secret-value-1234567890123456789",
      "<CODE_HMAC_KEY-goes-here-1234567890>",
    ]) {
      expect(problems({ ...valid, CODE_HMAC_KEY: bad }).join()).toMatch(/placeholder/);
    }
  });

  it("SEC-051f refuses URLs that still contain <placeholders> or use the wrong protocol", () => {
    expect(problems({ ...valid, DATABASE_URL: "postgresql://u:<POSTGRES_PASSWORD>@127.0.0.1/db" })).not.toHaveLength(0);
    expect(problems({ ...valid, DATABASE_URL: "mysql://u:p@127.0.0.1/db" }).join()).toMatch(/DATABASE_URL/);
    expect(problems({ ...valid, REDIS_URL: "http://127.0.0.1:6379" }).join()).toMatch(/REDIS_URL/);
  });

  it("SEC-051g requires https and secure remote SMTP in production", () => {
    const p = problems({
      ...valid,
      NODE_ENV: "production",
      APP_URL: "http://portal.test",
      SMTP_HOST: "smtp.remote.test",
    }).join();
    expect(p).toMatch(/APP_URL: must use https/);
    expect(p).toMatch(/SMTP_SECURE/);
    expect(
      problems({
        ...valid,
        NODE_ENV: "production",
        APP_URL: "https://portal.test",
        TRUSTED_PROXY_HOPS: "1",
        MAIL_SYSTEM_FROM: "Portal <alerts@arkhyatech.com>",
      }),
    ).toEqual([]);
  });

  it("SEC-051j production allows plain http / SMTP only to this machine (localhost)", () => {
    expect(problems({ ...valid, NODE_ENV: "production", APP_URL: "http://localhost:3000" })).toEqual([]);
    expect(problems({ ...valid, NODE_ENV: "production", APP_URL: "http://127.0.0.1:3000" })).toEqual([]);
    expect(problems({ ...valid, NODE_ENV: "production", APP_URL: "http://portal.test" }).join()).toMatch(/https/);
    expect(problems({ ...valid, NODE_ENV: "production", APP_URL: "http://localhost.evil.test" }).join()).toMatch(
      /https/,
    );
  });

  it("SEC-051h error messages name the setting but never print its value", () => {
    const secretValue = "short-but-sensitive";
    const err = (() => {
      try {
        parseEnv({ ...valid, CODE_HMAC_KEY: secretValue });
      } catch (e) {
        return e as Error;
      }
    })();
    expect(err?.message).toMatch(/CODE_HMAC_KEY/);
    expect(err?.message).not.toContain(secretValue);
  });

  it("SEC-051i rejects out-of-range numbers", () => {
    expect(problems({ ...valid, SMTP_PORT: "70000" }).join()).toMatch(/SMTP_PORT/);
    expect(problems({ ...valid, UPLOAD_MAX_MB: "0" }).join()).toMatch(/UPLOAD_MAX_MB/);
    expect(problems({ ...valid, SMTP_PORT: "abc" }).join()).toMatch(/SMTP_PORT/);
  });

  it("SEND-010 refuses a missing or unknown EMAIL_PROVIDER", () => {
    expect(problems({ ...valid, EMAIL_PROVIDER: undefined }).join()).toMatch(/EMAIL_PROVIDER/);
    expect(problems({ ...valid, EMAIL_PROVIDER: "carrier-pigeon" }).join()).toMatch(/EMAIL_PROVIDER must be one of/);
  });

  describe("sending address (PRD §5.3)", () => {
    const prod = {
      ...valid,
      NODE_ENV: "production",
      APP_URL: "https://portal.arkhyatech.com",
      TRUSTED_PROXY_HOPS: "1",
      SMTP_HOST: "smtp.provider.example",
      SMTP_USER: "alerts@arkhyatech.com",
      SMTP_PASSWORD: "app-password-value",
      SMTP_SECURE: "true",
    };
    it("SEC-051r production accepts the real sending address", () => {
      expect(problems({ ...prod, MAIL_SYSTEM_FROM: "Arkhya Tech Email Portal <alerts@arkhyatech.com>" })).toEqual([]);
    });
    it("SEC-051s production refuses a test or example sending domain", () => {
      for (const from of ["Portal <no-reply@portal.test>", "alerts@example.com"])
        expect(problems({ ...prod, MAIL_SYSTEM_FROM: from }).join(), from).toMatch(/MAIL_SYSTEM_FROM/);
    });
    it("SEC-051t a malformed sending address is refused everywhere (also in development)", () => {
      for (const from of ["alerts", "A <a@x.com>, B <b@x.com>", "Portal\r\nBcc: x@y.com <alerts@arkhyatech.com>"])
        expect(problems({ ...valid, MAIL_SYSTEM_FROM: from }).join(), from).toMatch(/MAIL_SYSTEM_FROM/);
    });
    it("SEC-051u error messages never repeat the value", () => {
      expect(problems({ ...valid, MAIL_SYSTEM_FROM: "secret-looking-value" }).join()).not.toContain(
        "secret-looking-value",
      );
    });
  });
});
