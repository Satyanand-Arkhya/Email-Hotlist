/**
 * Entry point of the background sender process.
 *
 *   pnpm worker   →  tsx --conditions=react-server --env-file-if-exists=.env worker/run.ts
 *
 * Settings are checked first (same rules as the web app) — before any module that uses them is loaded — so a bad
 * setting stops the process with a clear message.
 */
import { parseEnv } from "../src/server/env-schema";

async function main() {
  try {
    parseEnv(process.env);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
  const { logger } = await import("../src/server/logger");
  const { startWorker } = await import("./worker");
  const { stop } = startWorker();

  async function shutdown(signal: string) {
    logger().info({ signal }, "worker stopping");
    await stop();
    process.exit(0);
  }
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
}

void main();
