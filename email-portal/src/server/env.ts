import "server-only";
import { parseEnv, type Env } from "./env-schema";

/**
 * Validated environment settings. Parsed once, on first use; throws (and the app refuses to start)
 * if anything is missing or too weak. Never log this object.
 */
let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Tests only: forget the parsed settings so a test can change process.env (e.g. switch test mode on). */
export function resetEnvCacheForTests(): void {
  if (process.env.NODE_ENV !== "test") throw new Error("resetEnvCacheForTests is for tests only");
  cached = undefined;
}
