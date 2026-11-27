import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

// Tests read emails from the local Mailpit started by `pnpm services:up`.
process.env.MAILPIT_API ??= `http://127.0.0.1:${process.env.MAILPIT_UI_HOST_PORT ?? "58025"}`;

/**
 * End-to-end runs use their own database ("<name>_e2e") and Redis database (1), recreated empty at the start of
 * every run by scripts/e2e-prepare.ts (Project Plan 10.8), so test data never mixes with development data.
 * Set here, so the app, the worker and the tests' own database helper all inherit the same targets.
 * Idempotent: Playwright loads this file again in its test processes, which already carry the e2e values.
 */
function e2eDatabase(url: string | undefined): string | undefined {
  if (!url) return url;
  const u = new URL(url);
  if (!u.pathname.endsWith("_e2e")) u.pathname = `${u.pathname}_e2e`;
  return u.toString();
}
function e2eRedis(url: string | undefined): string | undefined {
  if (!url) return url;
  const u = new URL(url);
  u.pathname = `/${process.env.E2E_REDIS_DB ?? "1"}`;
  return u.toString();
}
// Missing settings stay missing (assigning undefined would store the text "undefined"); the prepare step reports them.
for (const [key, toE2e] of [
  ["DATABASE_URL", e2eDatabase],
  ["MIGRATION_DATABASE_URL", e2eDatabase],
  ["REDIS_URL", e2eRedis],
] as const) {
  const value = toE2e(process.env[key]);
  if (value) process.env[key] = value;
}

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;
/**
 * Short retry waits so "keeps failing" cases finish within a test. Both processes need them: the retry plan
 * (attempts, back-off) is fixed when the web app queues a recipient; the worker carries it out.
 */
const FAST_SENDING = { SEND_RETRY_BASE_MS: "200", SEND_MAX_ATTEMPTS: "2", SEND_RATE_PER_SECOND: "100" };

/** End-to-end tests run against a production build (next build + next start), like the real app. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `pnpm e2e:prepare && pnpm build && pnpm start -p ${PORT} -H 127.0.0.1`,
      url: baseURL,
      // Never reuse a running server: its sending settings may differ from FAST_SENDING.
      reuseExistingServer: false,
      timeout: 300_000,
      // The server's own address must match the browser's, or its same-site check (correctly) refuses every form post.
      env: { APP_URL: baseURL, ...FAST_SENDING },
    },
    {
      // The background sender, so tests see real delivery progress.
      command: "pnpm worker",
      wait: { stdout: /worker started/ },
      timeout: 120_000,
      env: { APP_URL: baseURL, ...FAST_SENDING },
    },
  ],
});
