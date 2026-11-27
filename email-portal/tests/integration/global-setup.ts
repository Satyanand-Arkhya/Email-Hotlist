import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RedisContainer, type StartedRedisContainer } from "@testcontainers/redis";
import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";

/**
 * Starts throw-away PostgreSQL, Redis and Mailpit containers for the integration run, applies the real
 * migrations as the owner, enables the least-privilege app role, and exposes everything through
 * process.env (test workers start afterwards and inherit it). Containers are removed when the run ends.
 */
let pg: StartedPostgreSqlContainer | undefined;
let redis: StartedRedisContainer | undefined;
let mailpit: StartedTestContainer | undefined;

export async function setup() {
  const redisPassword = randomBytes(24).toString("base64url");
  [pg, redis, mailpit] = await Promise.all([
    new PostgreSqlContainer("postgres:16-alpine").withDatabase("email_portal_test").start(),
    new RedisContainer("redis:8-alpine").withPassword(redisPassword).start(),
    new GenericContainer("axllent/mailpit:v1.34.0")
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp("/api/v1/info", 8025))
      .start(),
  ]);

  const ownerUrl = pg.getConnectionUri();
  const appUrl = new URL(ownerUrl);
  appUrl.username = "email_portal_app";
  appUrl.password = randomBytes(32).toString("base64url");

  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "http://localhost:3000",
    MIGRATION_DATABASE_URL: ownerUrl,
    DATABASE_URL: appUrl.toString(),
    REDIS_URL: redis.getConnectionUrl(),
    CODE_HMAC_KEY: randomBytes(32).toString("base64url"),
    EMAIL_PROVIDER: "simulated",
    WEBHOOK_SECRET: randomBytes(32).toString("base64url"),
    SEND_MAX_ATTEMPTS: "3",
    SEND_RETRY_BASE_MS: "50",
    SEND_RATE_PER_SECOND: "100",
    SMTP_HOST: mailpit.getHost(),
    SMTP_PORT: String(mailpit.getMappedPort(1025)),
    SMTP_SECURE: "false",
    MAIL_SYSTEM_FROM: "Arkhya Tech Email Portal <no-reply@portal.test>",
    MAILPIT_API: `http://${mailpit.getHost()}:${mailpit.getMappedPort(8025)}`,
    LOG_LEVEL: "silent",
  });

  // Same steps as production set-up (pnpm db:migrate && pnpm db:app-role), against the test database.
  // The CLIs are run directly with Node (no shell), so this works the same on Windows, macOS and Linux.
  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [script, ...args], { env: process.env, stdio: "pipe" });
  run("node_modules/prisma/build/index.js", ["migrate", "deploy"]);
  run("node_modules/tsx/dist/cli.mjs", ["scripts/db-app-role.ts"]);
}

export async function teardown() {
  await Promise.all([pg?.stop(), redis?.stop(), mailpit?.stop()]);
}
