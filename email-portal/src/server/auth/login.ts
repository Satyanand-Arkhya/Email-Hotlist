import "server-only";
import { db } from "../db";
import { env } from "../env";
import { logActivity } from "../activity";
import { hmacHex, randomCode6, randomToken, safeEqualHex, sha256Hex } from "../crypto";
import { emailSender } from "../email/sender";
import { signInCodeEmail } from "../email/templates";
import { ApiError, inactive } from "../http/errors";
import { consume, reset } from "../rate-limit";
import { normaliseEmail } from "@/lib/email-address";
import { verifyAgainstDummy, verifyPassword } from "./password";
import { createSession, endAllSessions, type SignedInUser } from "./session";

/** PRD §5.1: the code works once, expires after 10 minutes, and 5 wrong tries end it. */
export const CODE_MINUTES = 10;
export const CODE_MAX_TRIES = 5;
/** How long the browser's pending sign-in (between password and code) lasts. */
export const PENDING_MINUTES = 30;

export const WRONG_CREDENTIALS = "Email or password is incorrect.";

const codeHash = (userId: string, code: string) => hmacHex(env().CODE_HMAC_KEY, `login:${userId}:${code}`);

/** Creates a fresh code for the user, makes older unused codes invalid, and emails it. */
async function issueCode(user: { id: string; name: string; email: string }, now: Date): Promise<string> {
  const pendingToken = randomToken();
  const code = randomCode6();
  await db.$transaction([
    db.loginCode.updateMany({
      where: { userId: user.id, usedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    }),
    db.loginCode.create({
      data: {
        userId: user.id,
        pendingTokenHash: sha256Hex(pendingToken),
        codeHash: codeHash(user.id, code),
        expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
        createdAt: now,
      },
    }),
  ]);
  await emailSender().send(signInCodeEmail(user.email, user.name, code, CODE_MINUTES));
  await logActivity({
    actorId: null,
    subjectUserId: user.id,
    action: "LOGIN_CODE_SENT",
    details: "emailed a sign-in code",
  });
  return pendingToken;
}

/**
 * Step 1 (PRD F1): check email and password. Unknown email and wrong password give the same answer and take
 * the same time. An Inactive user with the right password is told the account is inactive.
 * Returns a pending-sign-in token for a short-lived cookie (no session yet).
 */
export async function startLogin(input: { email: string; password: string; ip: string }, now = new Date()) {
  const email = normaliseEmail(input.email);
  await consume("loginPerIp", input.ip);
  await consume("loginPerEmail", email);

  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    await verifyAgainstDummy(input.password);
    throw new ApiError("unauthenticated", WRONG_CREDENTIALS);
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw new ApiError("unauthenticated", WRONG_CREDENTIALS);
  }
  if (!user.isActive) throw inactive();

  const pendingToken = await issueCode(user, now);
  return { pendingToken, email: user.email };
}

/** The live code row for a pending-sign-in cookie, or null. */
async function pendingCode(pendingToken: string | undefined) {
  if (!pendingToken || pendingToken.length > 100) return null;
  const row = await db.loginCode.findUnique({
    where: { pendingTokenHash: sha256Hex(pendingToken) },
    include: { user: { select: { id: true, name: true, email: true, role: true, isActive: true } } },
  });
  if (!row || row.usedAt || row.invalidatedAt) return null;
  if (row.createdAt.getTime() + PENDING_MINUTES * 60_000 < Date.now()) return null;
  return row;
}

/** For the "Enter your sign-in code" screen: which address the code went to (or null → back to sign in). */
export async function pendingEmail(pendingToken: string | undefined): Promise<string | null> {
  return (await pendingCode(pendingToken))?.user.email ?? null;
}

const signInAgain = () => new ApiError("sign_in_again", "Your sign-in has expired. Please sign in again.");

/**
 * Step 2 (PRD F1): check the code. Right, unused, not expired, fewer than 5 wrong tries, user still Active →
 * start the session. Updates are conditional so two requests can't both use one code.
 */
export async function verifyCode(
  input: { pendingToken: string | undefined; code: string; ip: string; userAgent: string | null },
  now = new Date(),
): Promise<{ token: string; expiresAt: Date; user: SignedInUser }> {
  await consume("verifyPerIp", input.ip);
  const row = await pendingCode(input.pendingToken);
  if (!row) throw signInAgain();
  if (!row.user.isActive) {
    await db.loginCode.updateMany({ where: { id: row.id }, data: { invalidatedAt: now } });
    await endAllSessions(row.user.id);
    throw inactive();
  }
  if (row.attempts >= CODE_MAX_TRIES) throw tooManyCodes();
  if (row.expiresAt.getTime() <= now.getTime()) {
    throw new ApiError("code_expired", "This code has expired. Click Resend code to get a new one.");
  }

  if (!safeEqualHex(codeHash(row.user.id, input.code), row.codeHash)) {
    const bumped = await db.loginCode.updateMany({
      where: { id: row.id, attempts: { lt: CODE_MAX_TRIES }, usedAt: null, invalidatedAt: null },
      data: { attempts: { increment: 1 } },
    });
    const after = await db.loginCode.findUniqueOrThrow({ where: { id: row.id }, select: { attempts: true } });
    if (bumped.count === 0 || after.attempts >= CODE_MAX_TRIES) {
      await db.loginCode.updateMany({ where: { id: row.id }, data: { invalidatedAt: now } });
      throw tooManyCodes();
    }
    const left = CODE_MAX_TRIES - after.attempts;
    throw new ApiError(
      "wrong_code",
      `That code isn't right. You have ${left} ${left === 1 ? "try" : "tries"} left.`,
      undefined,
      undefined,
      { triesLeft: left },
    );
  }

  const used = await db.loginCode.updateMany({
    where: { id: row.id, usedAt: null, invalidatedAt: null, attempts: { lt: CODE_MAX_TRIES }, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (used.count !== 1) throw signInAgain();

  const session = await createSession(row.user.id, { ip: input.ip, userAgent: input.userAgent }, now);
  await logActivity({ actorId: row.user.id, subjectUserId: row.user.id, action: "LOGIN", details: "logged in" });
  await reset("loginPerEmail", row.user.email);
  const { isActive: _a, ...user } = row.user;
  return { ...session, user };
}

function tooManyCodes() {
  return new ApiError("too_many_codes", "Too many wrong codes. Please sign in again.");
}

/** Resend code (PRD F1): emails a new code; the old one stops working. Returns a new pending token. */
export async function resendCode(pendingToken: string | undefined, now = new Date()): Promise<string> {
  const row = await pendingCode(pendingToken);
  if (!row || row.attempts >= CODE_MAX_TRIES) throw signInAgain();
  if (!row.user.isActive) throw inactive();
  await consume("resendPerEmail", row.user.email);
  return issueCode(row.user, now);
}
