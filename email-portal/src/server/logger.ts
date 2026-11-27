import "server-only";
import pino from "pino";
import { env } from "./env";

/**
 * Structured server log. Secrets are removed before anything is written (SEC-056):
 * passwords, sign-in codes, tokens, cookies and authorization headers never reach the log.
 */
export const REDACT_PATHS = [
  "password",
  "*.password",
  "newPassword",
  "*.newPassword",
  "code",
  "*.code",
  "token",
  "*.token",
  "passwordHash",
  "*.passwordHash",
  "codeHash",
  "*.codeHash",
  "tokenHash",
  "*.tokenHash",
  "cookie",
  "*.cookie",
  "headers.cookie",
  "headers.authorization",
  'headers["set-cookie"]',
];

let instance: pino.Logger | undefined;

export function logger(): pino.Logger {
  instance ??= pino({
    level: env().LOG_LEVEL,
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
  });
  return instance;
}
