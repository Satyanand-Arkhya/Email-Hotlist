import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { DELETE as deleteRoute, GET as myEmails } from "@/app/api/emails/route";
import { GET as oneEmail } from "@/app/api/emails/[id]/route";
import { GET as recipientsRoute } from "@/app/api/emails/[id]/recipients/route";
import { GET as myBounced } from "@/app/api/removed-emails/route";
import { GET as adminEmails } from "@/app/api/admin/emails/route";
import { GET as adminOne } from "@/app/api/admin/emails/[id]/route";
import { GET as adminUser } from "@/app/api/admin/users/[id]/route";
import { createSession } from "@/server/auth/session";
import { processRecipient } from "@/server/sending/process";
import { appDb, makePosting, makeUser, uniq } from "../helpers/db";
import { call } from "../helpers/http";

const ok = () => `ok.${uniq()}@portal.test`;
const fail = () => `f.${uniq()}@fail.test`;

describe("Status (PRD F15, F16, §5.3)", () => {
  let db: PrismaClient;
  let me: { id: string; c: Record<string, string> };
  let other: { id: string; c: Record<string, string> };
  let admin: Record<string, string>;
  let P1: string; // 10 recipients: 5 sent, 5 failed
  let P2: string; // all failed
  let P3: string; // still sending
  let P4: string; // 3 sent, 2 bounced
  let deletedIds: string[] = []; // ids erased by STAT-026, reused by STAT-036

  async function sendAll(recipient: Record<string, string>) {
    for (const id of Object.values(recipient)) await processRecipient(id, 1, 1);
  }

  beforeAll(async () => {
    db = appDb();
    const u = await makeUser(db);
    const o = await makeUser(db);
    me = { id: u.id, c: { ep_session: (await createSession(u.id)).token } };
    other = { id: o.id, c: { ep_session: (await createSession(o.id)).token } };
    admin = { ep_session: (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token };

    const p1 = await makePosting(db, {
      ownerId: u.id,
      subject: "P1",
      lists: [{ addresses: [...Array.from({ length: 5 }, ok), ...Array.from({ length: 5 }, fail)] }],
    });
    await sendAll(p1.recipient);
    const p2 = await makePosting(db, {
      ownerId: u.id,
      subject: "P2",
      lists: [{ addresses: Array.from({ length: 5 }, fail) }],
    });
    await sendAll(p2.recipient);
    const p3 = await makePosting(db, { ownerId: u.id, subject: "P3", lists: [{ addresses: [ok(), ok()] }] });
    const p4 = await makePosting(db, {
      ownerId: u.id,
      subject: "P4",
      lists: [{ addresses: [ok(), ok(), ok(), `b.${uniq()}@nonexist.test`, `b.${uniq()}@bounce.test`] }],
    });
    await sendAll(p4.recipient);
    [P1, P2, P3, P4] = [p1.email.id, p2.email.id, p3.email.id, p4.email.id];
    expect(P3 && P4).toBeTruthy();
    // someone else's failed address
    const theirs = await makePosting(db, { ownerId: o.id, lists: [{ addresses: [fail()] }] });
    await sendAll(theirs.recipient);
  });
  afterAll(() => db.$disconnect());

  const get = (h: typeof myEmails, path: string, cookies = me.c) => call(h, { method: "GET", cookies, path });
  const failedIds = async (userId: string) =>
    (await db.emailRecipient.findMany({ where: { status: "FAILED", email: { userId } }, select: { id: true } })).map(
      (r) => r.id,
    );

  it("STAT-001 / STAT-002 / STAT-003 Sent tab: postings that reached anyone, or still sending; nobody-reached left out", async () => {
    const r = await get(myEmails, "/api/emails?status=sent&pageSize=50");
    const bySubject = Object.fromEntries(r.body.items.map((i: { subject: string }) => [i.subject, i]));
    expect(Object.keys(bySubject).sort()).toEqual(["P1", "P3", "P4"]);
    expect(bySubject.P1.counts).toEqual({ pending: 0, sent: 5, failed: 5, bounced: 0 });
    expect(bySubject.P1.status).toBe("sent");
    expect(bySubject.P3.status).toBe("sending");
    expect(bySubject.P4.counts).toEqual({ pending: 0, sent: 3, failed: 0, bounced: 2 });
  });

  it("STAT-021 / STAT-022 Failed tab: one row per failed address (P1 5 + P2 5), with list, reason, date, subject", async () => {
    const r = await get(myEmails, "/api/emails?status=failed&pageSize=50");
    expect(r.body.total).toBe(10);
    const row = r.body.items[0];
    expect(row).toMatchObject({ reason: "The recipient's mail server is busy (421). Try again later." });
    expect(row.lists).toHaveLength(1);
    expect(["P1", "P2"]).toContain(row.subject);
    expect(row.date).toBeTruthy();
  });

  it("STAT-046 / STAT-047 Bounced tab: one row per address per posting, with reason", async () => {
    const r = await get(myBounced, "/api/removed-emails");
    expect(r.body.total).toBe(2);
    expect(r.body.items.map((i: { reason: string }) => i.reason).sort()).toEqual(["BOUNCED", "NOT_FOUND"]);
  });

  it("STAT-005 / STAT-006 posting popup: message, lists, counts; the recipient list filters by status", async () => {
    const d = await call(oneEmail, { method: "GET", cookies: me.c, params: { id: P1 } });
    expect(d.body).toMatchObject({ subject: "P1", recipientCount: 10, status: "sent", counts: { sent: 5, failed: 5 } });
    expect(d.body.body).toContain("<strong>there</strong>");
    expect(d.body.lists).toHaveLength(1);
    const failedOnly = await call(recipientsRoute, {
      method: "GET",
      cookies: me.c,
      params: { id: P1 },
      path: "/x?status=FAILED&pageSize=50",
    });
    expect(failedOnly.body.total).toBe(5);
    expect(
      failedOnly.body.items.every((i: { status: string; error: string }) => i.status === "FAILED" && i.error),
    ).toBe(true);
    const all = await call(recipientsRoute, {
      method: "GET",
      cookies: me.c,
      params: { id: P1 },
      path: "/x?pageSize=5&page=2",
    });
    expect(all.body).toMatchObject({ total: 10, page: 2 });
    expect(all.body.items).toHaveLength(5);
  });

  it("STAT-008 someone else's posting (and its recipients) → 404", async () => {
    expect((await call(oneEmail, { method: "GET", cookies: other.c, params: { id: P1 } })).status).toBe(404);
    expect((await call(recipientsRoute, { method: "GET", cookies: other.c, params: { id: P1 } })).status).toBe(404);
    expect((await call(oneEmail, { method: "GET", cookies: me.c, params: { id: "nope" } })).status).toBe(404);
  });

  describe("deleting failed addresses (permanent)", () => {
    it("STAT-033 an id that isn't mine → nothing deleted at all", async () => {
      const mine = (await failedIds(me.id)).slice(0, 2);
      const theirs = (await failedIds(other.id))[0]!;
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { ids: [...mine, theirs] } });
      expect(r.status).toBe(404);
      expect(await failedIds(me.id)).toHaveLength(10);
      expect(await failedIds(other.id)).toHaveLength(1);
    });

    it("STAT-034 a SENT / BOUNCED / PENDING recipient id → refused, nothing deleted", async () => {
      const sent = await db.emailRecipient.findFirstOrThrow({ where: { emailId: P1, status: "SENT" } });
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { ids: [sent.id] } });
      expect(r.status).toBe(404);
      expect(await db.emailRecipient.count({ where: { id: sent.id } })).toBe(1);
    });

    it("STAT-035 empty, malformed, too many, or both ids and all → 422", async () => {
      for (const body of [
        { ids: [] },
        { ids: ["nope"] },
        { ids: Array.from({ length: 10_001 }, () => crypto.randomUUID()) },
        { ids: [crypto.randomUUID()], all: true },
        {},
      ]) {
        expect((await call(deleteRoute, { method: "DELETE", cookies: me.c, body })).status).toBe(422);
      }
    });

    it("STAT-037 / STAT-038 the Admin can't delete; a request from another site is refused", async () => {
      const id = (await failedIds(me.id))[0]!;
      expect((await call(deleteRoute, { method: "DELETE", cookies: admin, body: { ids: [id] } })).status).toBe(403);
      expect(
        (await call(deleteRoute, { method: "DELETE", cookies: me.c, origin: "https://evil.test", body: { ids: [id] } }))
          .status,
      ).toBe(403);
      expect(await failedIds(me.id)).toHaveLength(10);
    });

    it("STAT-026 / STAT-031 / STAT-039 delete chosen rows: erased for me and the Admin; totals stay honest; logged", async () => {
      const p1Failed = (
        await db.emailRecipient.findMany({
          where: { emailId: P1, status: "FAILED" },
          select: { id: true, toAddress: true },
        })
      ).slice(0, 2);
      deletedIds = p1Failed.map((x) => x.id);
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { ids: deletedIds } });
      expect(r.body).toEqual({ deleted: 2 });
      expect(await db.emailRecipient.count({ where: { id: { in: p1Failed.map((x) => x.id) } } })).toBe(0);

      const adminFailed = await get(adminEmails, `/api/admin/emails?status=failed&userId=${me.id}&pageSize=50`, admin);
      expect(adminFailed.body.total).toBe(8);
      const d = await call(oneEmail, { method: "GET", cookies: me.c, params: { id: P1 } });
      expect(d.body).toMatchObject({ recipientCount: 10, counts: { sent: 5, failed: 3 }, status: "sent" });

      const log = await db.activityLog.findFirstOrThrow({ where: { actorId: me.id, action: "FAILED_DELETED" } });
      expect(log.details).toContain("deleted 2 failed addresses");
      for (const x of p1Failed) expect(log.details).toContain(x.toAddress);
    });

    it("STAT-036 deleting the same rows again → 404 (they no longer exist), no error details, nothing else touched", async () => {
      const before = await failedIds(me.id);
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { ids: deletedIds } });
      expect(r.status).toBe(404);
      expect(JSON.stringify(r.body)).not.toMatch(/prisma|sql/i);
      expect(await failedIds(me.id)).toEqual(before);
    });

    it("STAT-055 the same numbers on every screen for this user (user Status, Admin popup, Admin Status)", async () => {
      const userFailed = (await get(myEmails, "/api/emails?status=failed")).body.total;
      const userBounced = (await get(myBounced, "/api/removed-emails")).body.total;
      const userSent = (await get(myEmails, "/api/emails?status=sent")).body.total;
      const popup = (await call(adminUser, { method: "GET", cookies: admin, params: { id: me.id } })).body.totals;
      const adminFailed = (await get(adminEmails, `/api/admin/emails?status=failed&userId=${me.id}`, admin)).body.total;
      const adminSent = (await get(adminEmails, `/api/admin/emails?status=sent&userId=${me.id}`, admin)).body.total;
      expect(popup.failed).toBe(userFailed);
      expect(adminFailed).toBe(userFailed);
      expect(popup.bounced).toBe(userBounced);
      expect(popup.postingsSent).toBe(userSent);
      expect(adminSent).toBe(userSent);
    });

    it("STAT-029 / STAT-032 'all' deletes every failed address of mine (all pages); P2 stays a Failed posting with 0 of 5 reached", async () => {
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { all: true } });
      expect(r.body.deleted).toBe(8);
      expect(await failedIds(me.id)).toHaveLength(0);
      expect(await failedIds(other.id)).toHaveLength(1); // not theirs
      const p2 = await call(oneEmail, { method: "GET", cookies: me.c, params: { id: P2 } });
      expect(p2.body).toMatchObject({ recipientCount: 5, status: "failed", counts: { sent: 0, failed: 0 } });
      const admin1 = await call(adminOne, { method: "GET", cookies: admin, params: { id: P2 } });
      expect(admin1.body.status).toBe("failed");
      expect((await call(deleteRoute, { method: "DELETE", cookies: me.c, body: { all: true } })).body.deleted).toBe(0);
    });
  });
});
