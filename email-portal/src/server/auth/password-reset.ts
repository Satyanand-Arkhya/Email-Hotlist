import "server-only";
import { db } from "../db";
import { env } from "../env";
import { logActivity } from "../activity";
import { hmacHex, randomToken, safeEqualHex } from "../crypto";
import { emailSender } from "../email/sender";
import { passwordResetEmail } from "../email/templates";
import { ApiError } from "../http/errors";
import { logger } from "../logger";
import { consume, reset } from "../rate-limit";
import { normaliseEmail } from "@/lib/email-address";
import { hashPassword, isAcceptablePassword, PASSWORD_MAX, PASSWORD_MIN } from "./password";
import { endAllSessions } from "./session";

/** PRD §5.1: a reset link works once and expires after 30 minutes. */
export const RESET_MINUTES = 30;
export const FORGOT_ANSWER = "If that address has an account, we've sent a reset link.";

const tokenHash = (token: string) => hmacHex(env().CODE_HMAC_KEY, `reset:${token}`);

/**
 * Forgot password (PRD F2). Always gives the same answer at the same speed: the lookup and the email happen
 * after the response is decided, so neither the text nor the timing shows whether the address has an account.
 */
export async function requestPasswordReset(input: { email: string; ip: string }): Promise<void> {
  const email = normaliseEmail(input.email);
  await consume("forgotPerIp", input.ip);
  await consume("forgotPerEmail", email);
  void sendResetLink(email).catch((err: unknown) => logger().error({ err }, "password reset email failed"));
}

async function sendResetLink(email: string, now = new Date()): Promise<void> {
  const user = await db.user.findUnique({ where: { email } });
  if (!user) return;
  const token = randomToken();
  await db.$transaction([
    db.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    }),
    db.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(now.getTime() + RESET_MINUTES * 60_000),
      },
    }),
  ]);
  // The token goes in the URL fragment (#), which browsers never send to servers or put in Referer headers.
  const link = `${env().APP_URL}/reset-password#token=${token}`;
  await emailSender().send(passwordResetEmail(user.email, user.name, link, RESET_MINUTES));
  await logActivity({
    actorId: null,
    subjectUserId: user.id,
    action: "PASSWORD_RESET_SENT",
    details: "emailed a password reset link",
  });
}

const linkInvalid = () => new ApiError("link_invalid", "This link has expired or was already used. Ask for a new one.");

/** Set a new password with a valid link (PRD F2): works once; ends every session of that person. */
export async function resetPassword(input: { token: string; password: string }, now = new Date()): Promise<void> {
  if (!isAcceptablePassword(input.password)) {
    throw new ApiError("validation_failed", "Some values are not valid.", {
      password: `Use ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`,
    });
  }
  if (!input.token || input.token.length > 100) throw linkInvalid();
  const hash = tokenHash(input.token);
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: hash }, include: { user: true } });
  if (!row || !safeEqualHex(row.tokenHash, hash) || row.usedAt || row.invalidatedAt || row.expiresAt <= now) {
    throw linkInvalid();
  }
  const passwordHash = await hashPassword(input.password);
  const claimed = await db.passwordResetToken.updateMany({
    where: { id: row.id, usedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) throw linkInvalid();

  await db.user.update({ where: { id: row.userId }, data: { passwordHash } });
  await endAllSessions(row.userId);
  await db.loginCode.updateMany({
    where: { userId: row.userId, usedAt: null, invalidatedAt: null },
    data: { invalidatedAt: now },
  });
  await logActivity({
    actorId: row.userId,
    subjectUserId: row.userId,
    action: "PASSWORD_SET",
    details: "set a new password",
  });
  await reset("loginPerEmail", row.user.email);
}
