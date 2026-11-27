import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { GET as usersRoute } from "@/app/api/admin/users/route";
import { GET as allLists } from "@/app/api/admin/mailing-lists/route";
import { GET as oneList } from "@/app/api/admin/mailing-lists/[id]/route";
import { GET as listAddresses } from "@/app/api/admin/mailing-lists/[id]/addresses/route";
import { GET as listRemoved } from "@/app/api/admin/mailing-lists/[id]/removed/route";
import { GET as listEmails } from "@/app/api/admin/mailing-lists/[id]/emails/route";
import { createSession } from "@/server/auth/session";
import { processRecipient } from "@/server/sending/process";
import { appDb, makePosting, makeUser, uniq } from "../helpers/db";
import { call } from "../helpers/http";

describe("Admin views (PRD F7, F8)", () => {
  let db: PrismaClient;
  let admin: Record<string, string>;
  let userCookie: Record<string, string>;
  let owner: { id: string; name: string };
  let listId: string;
  let deletedListId: string;
  let failedPostingId: string;

  beforeAll(async () => {
    db = appDb();
    admin = { ep_session: (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token };
    userCookie = { ep_session: (await createSession((await makeUser(db)).id)).token };
    const u = await makeUser(db, { name: `Owner ${uniq()}` });
    owner = { id: u.id, name: u.name };
    const sent = await makePosting(db, {
      ownerId: u.id,
      subject: "Sent to list",
      lists: [
        {
          name: `Java ${uniq()}`,
          addresses: [`a.${uniq()}@portal.test`, `b.${uniq()}@nonexist.test`, `c.${uniq()}@fail.test`],
        },
      ],
    });
    for (const id of Object.values(sent.recipient)) await processRecipient(id, 1, 1);
    listId = sent.lists[0]!.id;
    const removed = await db.mailingListEmail.create({
      data: { mailingListId: listId, email: `gone.${uniq()}@portal.test` },
    });
    await db.mailingListEmail.update({ where: { id: removed.id }, data: { deletedAt: new Date(), deletedById: u.id } });

    const nobody = await makePosting(db, {
      ownerId: u.id,
      subject: "Nobody got this",
      lists: [{ addresses: [`p.${uniq()}@policy.test`] }],
    });
    for (const id of Object.values(nobody.recipient)) await processRecipient(id, 1, 1);
    failedPostingId = nobody.email.id;
    deletedListId = nobody.lists[0]!.id;
    await db.mailingList.update({ where: { id: deletedListId }, data: { deletedAt: new Date(), deletedById: u.id } });
    await makeUser(db, { name: `Inactive ${uniq()}`, isActive: false });
  });
  afterAll(() => db.$disconnect());

  const get = (h: typeof dashboard, path = "/x", params?: Record<string, string>, cookies = admin) =>
    call(h, { method: "GET", cookies, path, params });

  describe("Dashboard", () => {
    it("DASH-002 the five totals and their detail lines match the database (emails sent = postings in Sent only)", async () => {
      const r = await get(dashboard);
      const emailsSent = await db.email.count({
        where: { recipients: { some: { status: { in: ["SENT", "PENDING"] } } } },
      });
      const failedGroups = await db.emailRecipient.groupBy({ by: ["emailId"], where: { status: "FAILED" } });
      expect(r.body.totals).toEqual({
        users: await db.user.count({ where: { role: "USER" } }),
        activeUsers: await db.user.count({ where: { role: "USER", isActive: true } }),
        mailingLists: await db.mailingList.count({ where: { deletedAt: null } }),
        addresses: await db.mailingListEmail.count({ where: { deletedAt: null, mailingList: { deletedAt: null } } }),
        emailsSent,
        peopleReached: await db.emailRecipient.count({ where: { status: "SENT" } }),
        failedAddresses: await db.emailRecipient.count({ where: { status: "FAILED" } }),
        postingsWithFailures: failedGroups.length,
        bouncedAddresses: await db.removedEmail.count(),
      });
      // Removed addresses and deleted lists are not counted as addresses.
      expect(r.body.totals.addresses).toBeLessThanOrEqual(await db.mailingListEmail.count());
      expect(emailsSent).toBeLessThan(await db.email.count()); // the nobody-reached posting isn't counted
    });

    it("DASH-005 Needs attention: postings nobody received and inactive users", async () => {
      const r = await get(dashboard);
      expect(r.body.attention.failedPostings.total).toBeGreaterThanOrEqual(1);
      expect(r.body.attention.failedPostings.items.some((p: { id: string }) => p.id === failedPostingId)).toBe(true);
      expect(r.body.attention.inactiveUsers.total).toBeGreaterThanOrEqual(1);
      expect(r.body.attention.inactiveUsers.items[0]).toHaveProperty("name");
    });

    it("DASH-008 erased failed rows no longer count", async () => {
      const before = (await get(dashboard)).body.totals.failedAddresses;
      const f = await db.emailRecipient.findFirstOrThrow({ where: { status: "FAILED", email: { userId: owner.id } } });
      await db.emailRecipient.delete({ where: { id: f.id } });
      expect((await get(dashboard)).body.totals.failedAddresses).toBe(before - 1);
    });

    it("DASH-004 users at a glance: each user's mailing lists, sent and failed counts; sortable by them", async () => {
      const r = await get(usersRoute, `/x?q=${encodeURIComponent(owner.name)}`);
      expect(r.body.items[0]).toMatchObject({ id: owner.id, listCount: 1, sentCount: 1 });
      const bySent = await get(usersRoute, "/x?sort=sent&order=desc&pageSize=20");
      const sents = bySent.body.items.map((i: { sentCount: number }) => i.sentCount);
      expect(sents).toEqual([...sents].sort((a, b) => b - a));
    });

    it("DASH-007 a User can't open the dashboard", async () => {
      expect((await get(dashboard, "/x", undefined, userCookie)).status).toBe(403);
    });
  });

  describe("Mailing lists (view only)", () => {
    it("AML-001 / AML-002 every user's lists with owner and counts; deleted ones included and marked", async () => {
      const r = await get(allLists, `/x?userId=${owner.id}`);
      expect(r.body.total).toBe(2);
      const live = r.body.items.find((i: { id: string }) => i.id === listId);
      expect(live).toMatchObject({ ownerId: owner.id, ownerName: owner.name, addressCount: 3, deletedAt: null });
      expect(r.body.items.find((i: { id: string }) => i.id === deletedListId).deletedAt).toBeTruthy();
    });

    it("AML-003 search by list or owner name; user filter must be a valid id", async () => {
      expect((await get(allLists, `/x?q=${encodeURIComponent(owner.name)}`)).body.total).toBe(2);
      expect((await get(allLists, "/x?userId=nope")).status).toBe(422);
    });

    it("AML-004 one list: owner, Deleted note with who and when, counts", async () => {
      const live = await get(oneList, "/x", { id: listId });
      expect(live.body).toMatchObject({
        owner: { id: owner.id },
        deletedAt: null,
        addressCount: 3,
        bouncedCount: 1,
        removedCount: 1,
      });
      const del = await get(oneList, "/x", { id: deletedListId });
      expect(del.body.deletedAt).toBeTruthy();
      expect(del.body.deletedBy).toBe(owner.name);
    });

    it("AML-004b addresses (Bounced kept), addresses the owner removed (with dates), emails sent to the list", async () => {
      const a = await get(listAddresses, "/x", { id: listId });
      expect(a.body.total).toBe(3);
      expect(a.body.items.filter((i: { bouncedAt: string | null }) => i.bouncedAt)).toHaveLength(1);
      const rm = await get(listRemoved, "/x", { id: listId });
      expect(rm.body.total).toBe(1);
      expect(rm.body.items[0].removedAt).toBeTruthy();
      const e = await get(listEmails, "/x", { id: listId });
      expect(e.body.items.map((i: { subject: string }) => i.subject)).toEqual(["Sent to list"]);
    });

    it("AML-004c a deleted list still opens with all its addresses", async () => {
      expect((await get(listAddresses, "/x", { id: deletedListId })).body.total).toBe(1);
    });

    it("AML-006 / AML-007 unknown or malformed list → 404; a User can't use these routes", async () => {
      expect((await get(oneList, "/x", { id: crypto.randomUUID() })).status).toBe(404);
      expect((await get(oneList, "/x", { id: "x" })).status).toBe(404);
      expect((await get(allLists, "/x", undefined, userCookie)).status).toBe(403);
      expect((await get(oneList, "/x", { id: listId }, userCookie)).status).toBe(403);
    });
  });
});
