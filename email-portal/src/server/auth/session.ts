import "server-only";
import type { Role } from "@/generated/prisma/client";
import { db } from "../db";
import { env } from "../env";
import { randomToken, sha256Hex } from "../crypto";

/** PRD §5.1: a session ends after 60 minutes without activity, and after 12 hours at most. */
export const SESSION_IDLE_MS = 60 * 60 * 1000;
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;
/** lastSeenAt is written at most once a minute, to avoid a database write on every request. */
const TOUCH_EVERY_MS = 60 * 1000;

/** `__Host-` cookies are locked to this exact site and path (no Domain), and must be Secure (HTTPS). */
export function sessionCookieName(): string {
  return new URL(env().APP_URL).protocol === "https:" ? "__Host-ep_session" : "ep_session";
}

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: new URL(env().APP_URL).protocol === "https:",
    sameSite: "strict" as const,
    path: "/",
    expires,
  };
}

export interface SignedInUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export type SessionCheck =
  { ok: true; user: SignedInUser; sessionId: string } | { ok: false; reason: "none" | "expired" | "inactive" };

/** Starts a session after a successful sign-in. Returns the cookie token (only its hash is stored). */
export async function createSession(
  userId: string,
  meta: { ip?: string; userAgent?: string | null } = {},
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_MS);
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256Hex(token),
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      ipAddress: meta.ip && meta.ip !== "unknown" ? meta.ip.slice(0, 45) : null,
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 512) : null,
    },
  });
  return { token, expiresAt };
}

/**
 * Checks a session cookie on every request (PRD §5.1): it must exist, not be idle for 60 minutes,
 * not be older than 12 hours, and belong to an Active user. Expired or inactive sessions are deleted.
 */
export async function checkSession(token: string | undefined | null, now = new Date()): Promise<SessionCheck> {
  if (!token || token.length > 100) return { ok: false, reason: "none" };
  const session = await db.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { user: { select: { id: true, name: true, email: true, role: true, isActive: true } } },
  });
  if (!session) return { ok: false, reason: "none" };

  const idleExpired = now.getTime() - session.lastSeenAt.getTime() > SESSION_IDLE_MS;
  if (idleExpired || session.expiresAt.getTime() <= now.getTime()) {
    await db.session.deleteMany({ where: { id: session.id } });
    return { ok: false, reason: "expired" };
  }
  if (!session.user.isActive) {
    await endAllSessions(session.user.id);
    return { ok: false, reason: "inactive" };
  }
  if (now.getTime() - session.lastSeenAt.getTime() >= TOUCH_EVERY_MS) {
    await db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: now } });
  }
  const { isActive: _active, ...user } = session.user;
  return { ok: true, user, sessionId: session.id };
}

/** Log out: deletes this session on the server. */
export async function endSession(token: string | undefined | null): Promise<void> {
  if (!token || token.length > 100) return;
  await db.session.deleteMany({ where: { tokenHash: sha256Hex(token) } });
}

/** Ends every session of a user (made Inactive, password reset). */
export async function endAllSessions(userId: string): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { userId } });
  return count;
}
