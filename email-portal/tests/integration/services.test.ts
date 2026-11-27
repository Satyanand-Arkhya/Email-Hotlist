import { afterAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import Redis from "ioredis";
import { clearMailbox, listMessages } from "../helpers/mailpit";

/** INFRA: the integration test environment itself works (real PostgreSQL, Redis, Mailpit). */
describe("test services", () => {
  const redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true, maxRetriesPerRequest: 1 });
  afterAll(() => redis.disconnect());

  it("INFRA-001 PostgreSQL 16 is reachable", async () => {
    const pg = new Client({ connectionString: process.env.DATABASE_URL });
    await pg.connect();
    try {
      const { rows } = await pg.query<{ v: string }>("select current_setting('server_version') as v");
      expect(rows[0]?.v).toMatch(/^16\./);
    } finally {
      await pg.end();
    }
  });

  it("INFRA-002 Redis requires the password and answers PING", async () => {
    await redis.connect();
    expect(await redis.ping()).toBe("PONG");

    const url = new URL(process.env.REDIS_URL!);
    url.password = "";
    const noAuth = new Redis(url.toString(), { lazyConnect: true, maxRetriesPerRequest: 0, retryStrategy: () => null });
    const errors: string[] = [];
    noAuth.on("error", (e: Error) => errors.push(e.message));
    try {
      // Without the password Redis refuses the connection handshake, so nothing can be read or written.
      await expect(noAuth.connect().then(() => noAuth.ping())).rejects.toThrow();
      expect(errors.join(" ")).toMatch(/NOAUTH/);
    } finally {
      noAuth.disconnect();
    }
  });

  it("INFRA-003 Mailpit API works and can be emptied", async () => {
    await clearMailbox();
    expect(await listMessages()).toEqual([]);
  });
});
