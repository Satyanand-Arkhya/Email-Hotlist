import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  SESSION_IDLE_MS,
  SESSION_MAX_MS,
  checkSession,
  createSession,
  endAllSessions,
  endSession,
} from "@/server/auth/session";
import { sha256Hex } from "@/server/crypto";
import { appDb, makeUser } from "../helpers/db";

const MIN = 60_000;

describe("sessions (PRD §5.1)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = appDb();
  });
  afterAll(() => db.$disconnect());

  it("AUTH-021a a new session works and returns the user without secrets", async () => {
    const u = await makeUser(db);
    const { token, expiresAt } = await createSession(u.id, { ip: "1.2.3.4", userAgent: "UA" });
    const res = await checkSession(token);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.user).toEqual({ id: u.id, name: u.name, email: u.email, role: "USER" });
      expect(Object.keys(res.user)).not.toContain("passwordHash");
    }
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(SESSION_MAX_MS - MIN);
  });

  it("AUTH-048 only a hash of the token is stored", async () => {
    const u = await makeUser(db);
    const { token } = await createSession(u.id);
    const rows = await db.session.findMany({ where: { userId: u.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(sha256Hex(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("AUTH-049 a random, empty or over-long token is refused", async () => {
    expect((await checkSession("x".repeat(43))).ok).toBe(false);
    expect((await checkSession("")).ok).toBe(false);
    expect((await checkSession(undefined)).ok).toBe(false);
    expect((await checkSession("x".repeat(5000))).ok).toBe(false);
  });

  it("AUTH-043 after 60 minutes without activity the session ends and is deleted", async () => {
    const u = await makeUser(db);
    const start = new Date();
    const { token } = await createSession(u.id, {}, start);
    const later = new Date(start.getTime() + SESSION_IDLE_MS + 1000);
    expect(await checkSession(token, later)).toEqual({ ok: false, reason: "expired" });
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
  });

  it("AUTH-045 activity keeps the session alive past 60 minutes from the start", async () => {
    const u = await makeUser(db);
    const start = new Date();
    const { token } = await createSession(u.id, {}, start);
    expect((await checkSession(token, new Date(start.getTime() + 59 * MIN))).ok).toBe(true);
    expect((await checkSession(token, new Date(start.getTime() + 118 * MIN))).ok).toBe(true);
  });

  it("AUTH-044 after 12 hours the session ends even with constant activity", async () => {
    const u = await makeUser(db);
    const start = new Date();
    const { token } = await createSession(u.id, {}, start);
    for (let t = 30; t < 12 * 60; t += 30) {
      expect((await checkSession(token, new Date(start.getTime() + t * MIN))).ok).toBe(true);
    }
    expect((await checkSession(token, new Date(start.getTime() + SESSION_MAX_MS + MIN))).ok).toBe(false);
  });

  it("AUTH-046a an Inactive user's session is refused and all their sessions end", async () => {
    const u = await makeUser(db);
    const a = await createSession(u.id);
    await createSession(u.id);
    await db.user.update({ where: { id: u.id }, data: { isActive: false } });
    expect(await checkSession(a.token)).toEqual({ ok: false, reason: "inactive" });
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
  });

  it("AUTH-041a / AUTH-042 log out deletes the session; the old cookie no longer works", async () => {
    const u = await makeUser(db);
    const { token } = await createSession(u.id);
    await endSession(token);
    expect((await checkSession(token)).ok).toBe(false);
  });

  it("AUTH-058a ending all sessions (password reset / Inactive) leaves other users alone", async () => {
    const [a, b] = [await makeUser(db), await makeUser(db)];
    await createSession(a.id);
    await createSession(a.id);
    const keep = await createSession(b.id);
    expect(await endAllSessions(a.id)).toBe(2);
    expect((await checkSession(keep.token)).ok).toBe(true);
  });
});
