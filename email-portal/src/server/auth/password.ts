import { hash, verify, type Algorithm } from "@node-rs/argon2";
import { randomInt } from "node:crypto";

/** PRD §5.1: at least 10 characters. The upper limit stops huge inputs from being hashed (denial of service). */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 256;

/** Argon2id with OWASP-recommended cost (19 MiB memory, 2 iterations, 1 lane). */
const ARGON2ID = 2 as Algorithm; // Algorithm.Argon2id (const enum can't be imported with isolatedModules)
const OPTIONS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function isAcceptablePassword(password: string): boolean {
  return password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX && password.trim().length > 0;
}

export async function hashPassword(password: string): Promise<string> {
  if (!isAcceptablePassword(password)) throw new Error("Password does not meet the rules");
  return hash(password, OPTIONS);
}

/** True only if the password matches. Malformed hashes or over-long input simply return false. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  if (password.length === 0 || password.length > PASSWORD_MAX) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;
/**
 * Spend the same time as a real check when the email is unknown, so response time doesn't reveal
 * which addresses have accounts (AUTH-010).
 */
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hash("dummy-password-for-timing-only", OPTIONS);
  await verifyPassword(await dummyHash, password.slice(0, PASSWORD_MAX) || "x");
  return false;
}

/** Letters and digits without look-alikes (0/O, 1/l/I) so emailed passwords are easy to type. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Random password for new users (Add user → Save & send): 20 characters ≈ 116 bits. */
export function generatePassword(length = 20): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(0, ALPHABET.length)];
  return out;
}
