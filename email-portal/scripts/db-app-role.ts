/**
 * Gives the least-privilege app role (created by the first migration) its login password,
 * taken from DATABASE_URL. Runs as the owner (MIGRATION_DATABASE_URL). Safe to run again.
 *
 *   pnpm db:app-role
 */
import "dotenv/config";
import { Client } from "pg";

const APP_ROLE = "email_portal_app";

async function main() {
  const ownerUrl = process.env.MIGRATION_DATABASE_URL;
  const appUrl = process.env.DATABASE_URL;
  if (!ownerUrl || !appUrl) throw new Error("MIGRATION_DATABASE_URL and DATABASE_URL must both be set");

  const app = new URL(appUrl);
  const user = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  if (user !== APP_ROLE) throw new Error(`DATABASE_URL must use the ${APP_ROLE} account`);
  if (password.length < 32) throw new Error("The app database password must be at least 32 characters");

  const owner = new Client({ connectionString: ownerUrl });
  await owner.connect();
  try {
    const exists = await owner.query("select 1 from pg_roles where rolname = $1", [APP_ROLE]);
    if (exists.rowCount !== 1) throw new Error(`Role ${APP_ROLE} not found; run the migrations first`);
    // ALTER ROLE can't take bind parameters; escapeLiteral quotes the password safely.
    await owner.query(`ALTER ROLE ${APP_ROLE} WITH LOGIN PASSWORD ${owner.escapeLiteral(password)}`);
    console.log(`Login enabled for ${APP_ROLE}.`);
  } finally {
    await owner.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
