import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * INFRA-041…043: the E2E prepare step drops and recreates a database, so it must refuse anything that isn't a
 * dedicated "_e2e" database and a non-zero Redis database — before connecting to either.
 * The URLs point at a closed port: if a check were missing, the script would fail later with a connection
 * error instead of the expected refusal, and the test would fail.
 */
const owner = (db: string) => `postgresql://owner:pw@127.0.0.1:1/${db}`;
const app = (db: string) => `postgresql://email_portal_app:pw@127.0.0.1:1/${db}`;
const redis = (n: number) => `redis://:pw@127.0.0.1:1/${n}`;

function prepare(env: Record<string, string>) {
  const r = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/e2e-prepare.ts"], {
    // Only what the script needs: no real database or Redis settings leak in from this machine.
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", ...env },
    encoding: "utf8",
    timeout: 30_000,
  });
  return { code: r.status, err: r.stderr };
}

describe("E2E database prepare refusals (Project Plan 10.8)", () => {
  it("INFRA-041 refuses a database whose name doesn't end in _e2e (e.g. the development database)", () => {
    const r = prepare({
      MIGRATION_DATABASE_URL: owner("email_portal"),
      DATABASE_URL: app("email_portal"),
      REDIS_URL: redis(1),
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain('refusing to reset "email_portal"');
  });

  it("INFRA-041b refuses names that only contain _e2e or try to inject SQL", () => {
    for (const db of ["email_e2e_portal", "x_e2e;drop", "E2E_e2e", "_e2e"]) {
      const r = prepare({ MIGRATION_DATABASE_URL: owner(db), DATABASE_URL: app(db), REDIS_URL: redis(1) });
      expect(r.code, db).toBe(1);
      expect(r.err, db).toContain("refusing to reset");
    }
  });

  it("INFRA-042 refuses Redis database 0 (also when no database number is given)", () => {
    for (const url of [redis(0), "redis://:pw@127.0.0.1:1"]) {
      const r = prepare({
        MIGRATION_DATABASE_URL: owner("email_portal_e2e"),
        DATABASE_URL: app("email_portal_e2e"),
        REDIS_URL: url,
      });
      expect(r.code, url).toBe(1);
      expect(r.err, url).toContain("refusing to empty Redis database 0");
    }
  });

  it("INFRA-043 refuses when the app and owner URLs name different databases", () => {
    const r = prepare({
      MIGRATION_DATABASE_URL: owner("email_portal_e2e"),
      DATABASE_URL: app("email_portal"),
      REDIS_URL: redis(1),
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("must use the same e2e database");
  });

  it("INFRA-043b refuses when a setting is missing", () => {
    const r = prepare({ MIGRATION_DATABASE_URL: owner("email_portal_e2e") });
    expect(r.code).toBe(1);
    expect(r.err).toContain("must be set");
  });
});
