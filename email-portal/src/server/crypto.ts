import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** Cryptographically random token, URL-safe (default 32 bytes = 256 bits). Used for sessions, pending sign-ins, reset links. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 as 64 hex chars. Enough for high-entropy tokens (session cookies) that can't be guessed. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Keyed hash (HMAC-SHA256) as 64 hex chars. Used for low-entropy secrets such as 6-digit sign-in codes. */
export function hmacHex(key: string, value: string): string {
  return createHmac("sha256", key).update(value, "utf8").digest("hex");
}

/** Constant-time comparison of two hex digests (no early exit that leaks how many characters matched). */
export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

/** Uniformly random 6-digit code, leading zeros kept ("000000"–"999999"). */
export function randomCode6(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}
