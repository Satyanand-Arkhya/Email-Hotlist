/**
 * Prepares a fresh, separate database and Redis database for an end-to-end run (Project Plan 10.8):
 * drops and recreates the e2e database, applies the real migrations, enables the app role, and empties the e2e
 * Redis database. The settings come from playwright.config.ts, which points every URL at the "_e2e" targets.
 *
 * Safety: refuses to touch any database whose name doesn't end in "_e2e", or Redis database 0.
 */
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import Redis from "ioredis";

function fail(message: string): never {
  console.error(`e2e-prepare: ${message}`);
  process.exit(1);
}

async function main() {
  const ownerUrl = process.env.MIGRATION_DATABASE_URL;
  const appUrl = process.env.DATABASE_URL;
  const redisUrl = process.env.REDIS_URL;
  if (!ownerUrl || !appUrl || !redisUrl) fail("MIGRATION_DATABASE_URL, DATABASE_URL and REDIS_URL must be set");

  const owner = new URL(ownerUrl);
  const dbName = decodeURIComponent(owner.pathname.slice(1));
  if (!/^[a-z0-9_]+_e2e$/.test(dbName)) fail(`refusing to reset "${dbName}": only databases ending in _e2e`);
  if (new URL(appUrl).pathname.slice(1) !== dbName)
    fail("DATABASE_URL and MIGRATION_DATABASE_URL must use the same e2e database");
  const redisDb = Number(new URL(redisUrl).pathname.slice(1) || "0");
  if (!Number.isInteger(redisDb) || redisDb === 0)
    fail("refusing to empty Redis database 0: use a separate one (e.g. /1)");

  // Connect to the maintenance database to drop / create the e2e one.
  const maintenance = new URL(ownerUrl);
  maintenance.pathname = "/postgres";
  const pg = new Client({ connectionString: maintenance.toString() });
  await pg.connect();
  try {
    await pg.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(dbName)} WITH (FORCE)`);
    await pg.query(`CREATE DATABASE ${pg.escapeIdentifier(dbName)}`);
  } finally {
    await pg.end();
  }

  const run = (script: string, args: string[]) =>
    execFileSync(process.execPath, [script, ...args], { env: process.env, stdio: "pipe" });
  run("node_modules/prisma/build/index.js", ["migrate", "deploy"]);
  run("node_modules/tsx/dist/cli.mjs", ["scripts/db-app-role.ts"]);

  const redis = new Redis(redisUrl, { maxRetriesPerRequest: 2 });
  try {
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }
  console.log(`e2e-prepare: fresh database ${dbName} and Redis db ${redisDb} ready`);
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
