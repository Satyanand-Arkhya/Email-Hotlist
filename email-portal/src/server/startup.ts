import "server-only";
import { env } from "./env";

/**
 * Node.js-only start-up checks, loaded from instrumentation.ts.
 * A missing or weak setting stops the server instead of letting it run half-configured (SEC-051k).
 */
export function checkStartup(): void {
  try {
    env();
  } catch (e) {
    // The message names the bad settings, never their values.
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
