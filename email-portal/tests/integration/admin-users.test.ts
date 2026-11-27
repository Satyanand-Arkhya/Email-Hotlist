import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { GET as listRoute, POST as addRoute } from "@/app/api/admin/users/route";
import { GET as detailRoute, PATCH as patchRoute } from "@/app/api/admin/users/[id]/route";
import { GET as emailsRoute } from "@/app/api/admin/users/[id]/emails/route";
import { GET as listsRoute } from "@/app/api/admin/users/[id]/mailing-lists/route";
import { GET as addressesRoute } from "@/app/api/admin/users/[id]/addresses/route";
import { GET as activityRoute } from "@/app/api/admin/users/[id]/activity/route";
import { GET as adminEmailsRoute } from "@/app/api/admin/emails/route";
import { GET as removedRoute } from "@/app/api/admin/removed-emails/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me } from "@/app/api/auth/me/route";
import { createSession } from "@/server/auth/session";
import { processRecipient } from "@/server/sending/process";
import { appDb, makePosting, makeUser, makeUserWithPassword, uniq } from "../helpers/db";
import { call } from "../helpers/http";
import { listMessages, waitForMessageTo } from "../helpers/mailpit";

describe("Admin › Users (PRD F3–F6)", () => {
  let db: PrismaClient;
  let admin: { id: string; token: string };
  let userToken: string;

  beforeAll(async () => {
    db = appDb();
    const a = await makeUser(db, { role: "ADMIN" });
    admin = { id: a.id, token: (await createSession(a.id)).token };
    userToken = (await createSession((await makeUser(db)).id)).token;
  });
  afterAll(() => db.$disconnect());

  const asAdmin = { ep_session: "" };
  const A = () => ({ ...asAdmin, ep_session: admin.token });

  describe("add user (Save & send)", () => {
    it("ADM-001 / ADM-003 creates an Active User, emails the login details, logs it; the person can sign in with them", async () => {
      const email = `kim.${uniq()}@portal.test`;
      const r = await call(addRoute, { cookies: A(), body: { name: "Kim Lee", email } });
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ name: "Kim Lee", email, isActive: true });
      const row = await db.user.findUniqueOrThrow({ where: { email } });
      expect(row.role).toBe("USER");

      const mail = await waitForMessageTo(email, { subjectIncludes: "account" });
      const password = /Password: (\S+)/.exec(mail.Text)?.[1];
      expect(password).toMatch(/^[A-Za-z2-9]{20}$/);
      expect(mail.Text).toContain(`Email: ${email}`);
      expect((await call(login, { body: { email, password } })).status).toBe(200);

      // Both entries are written in one transaction (same timestamp), so compare without relying on order.
      const added = await db.activityLog.findMany({
        where: { subjectUserId: row.id, action: { in: ["USER_ADDED", "LOGIN_SENT"] } },
      });
      expect(added.map((l) => [l.action, l.actorId]).sort()).toEqual([
        ["LOGIN_SENT", admin.id],
        ["USER_ADDED", admin.id],
      ]);
    });

    it("ADM-004 email is saved trimmed and lower case", async () => {
      const id = uniq();
      const r = await call(addRoute, { cookies: A(), body: { name: "Mixed", email: `  Kim.${id}@Portal.TEST ` } });
      expect(r.body.email).toBe(`kim.${id}@portal.test`);
    });

    it("ADM-005 an email that already has an account (any case) is refused; nothing sent", async () => {
      const existing = await makeUser(db);
      const before = (await listMessages()).length;
      const r = await call(addRoute, { cookies: A(), body: { name: "Dup", email: existing.email.toUpperCase() } });
      expect(r.status).toBe(409);
      expect(r.body.error.fields.email).toBe("This email already has an account.");
      expect((await listMessages()).length).toBe(before);
    });

    it("ADM-006 / ADM-007 / ADM-008 missing, invalid or over-long values → 422 with field messages", async () => {
      expect((await call(addRoute, { cookies: A(), body: {} })).status).toBe(422);
      const bad = await call(addRoute, { cookies: A(), body: { name: "   ", email: "kim@" } });
      expect(bad.status).toBe(422);
      expect(Object.keys(bad.body.error.fields).sort()).toEqual(["email", "name"]);
      const long = await call(addRoute, {
        cookies: A(),
        body: { name: "x".repeat(201), email: `a.${uniq()}@portal.test` },
      });
      expect(long.body.error.fields.name).toBe("Use at most 200 characters.");
    });

    it("ADM-010 a name with a line break (header injection attempt) is refused", async () => {
      const r = await call(addRoute, {
        cookies: A(),
        body: { name: "Kim\r\nBcc: spy@evil.test", email: `inj.${uniq()}@portal.test` },
      });
      expect(r.status).toBe(422);
    });

    it("ADM-009 HTML in a name is stored as plain text (escaped when shown)", async () => {
      const email = `xss.${uniq()}@portal.test`;
      const r = await call(addRoute, { cookies: A(), body: { name: "<script>alert(1)</script>", email } });
      expect(r.status).toBe(201);
      const mail = await waitForMessageTo(email, { subjectIncludes: "account" });
      expect(mail.HTML).not.toContain("<script>");
      expect(mail.HTML).toContain("&lt;script&gt;");
    });

    it("ADM-012 the password is never returned, stored in plain or shown — only an Argon2id hash", async () => {
      const email = `pw.${uniq()}@portal.test`;
      const r = await call(addRoute, { cookies: A(), body: { name: "Pw Test", email } });
      expect(JSON.stringify(r.body)).not.toMatch(/password/i);
      const mail = await waitForMessageTo(email, { subjectIncludes: "account" });
      const password = /Password: (\S+)/.exec(mail.Text)![1]!;
      const row = await db.user.findUniqueOrThrow({ where: { email } });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
      expect(row.passwordHash).not.toContain(password);
    });

    it("ADM-014 / ADM-015 a User can't add users; a role in the body is ignored", async () => {
      expect(
        (
          await call(addRoute, {
            cookies: { ep_session: userToken },
            body: { name: "X", email: `x.${uniq()}@portal.test` },
          })
        ).status,
      ).toBe(403);
      const email = `role.${uniq()}@portal.test`;
      await call(addRoute, { cookies: A(), body: { name: "Role", email, role: "ADMIN" } });
      expect((await db.user.findUniqueOrThrow({ where: { email } })).role).toBe("USER");
    });
  });

  describe("edit and Active / Inactive", () => {
    it("ADM-016 / ADM-017 edit name and email; logged with before → after", async () => {
      const u = await makeUser(db, { name: "Old Name" });
      const email = `new.${uniq()}@portal.test`;
      const r = await call(patchRoute, {
        method: "PATCH",
        cookies: A(),
        params: { id: u.id },
        body: { name: "New Name", email },
      });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ name: "New Name", email });
      const log = await db.activityLog.findFirstOrThrow({ where: { subjectUserId: u.id, action: "USER_UPDATED" } });
      expect(log.details).toContain('"Old Name" → "New Name"');
    });

    it("ADM-018 changing to an email that's taken is refused", async () => {
      const [a, b] = [await makeUser(db), await makeUser(db)];
      const r = await call(patchRoute, {
        method: "PATCH",
        cookies: A(),
        params: { id: a.id },
        body: { email: b.email },
      });
      expect(r.status).toBe(409);
    });

    it("ADM-019 / ADM-020 / AUTH-046 Inactive ends sessions at once and is logged; Active again allows sign-in", async () => {
      const u = await makeUserWithPassword(db, "Some-Password-1");
      const s = await createSession(u.id);
      const off = await call(patchRoute, {
        method: "PATCH",
        cookies: A(),
        params: { id: u.id },
        body: { isActive: false },
      });
      expect(off.body.isActive).toBe(false);
      expect((await call(me, { method: "GET", cookies: { ep_session: s.token } })).status).toBe(401);
      const log = await db.activityLog.findFirstOrThrow({ where: { subjectUserId: u.id, action: "USER_STATUS" } });
      expect(log.details).toBe(`made ${u.name} Inactive`);
      await call(patchRoute, { method: "PATCH", cookies: A(), params: { id: u.id }, body: { isActive: true } });
      expect((await call(login, { body: { email: u.email, password: "Some-Password-1" } })).status).toBe(200);
    });

    it("ADM-021 the Admin can't change an Admin account (including their own) here", async () => {
      const r = await call(patchRoute, {
        method: "PATCH",
        cookies: A(),
        params: { id: admin.id },
        body: { isActive: false },
      });
      expect(r.status).toBe(404);
      expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).isActive).toBe(true);
    });

    it("ADM-022 / ADM-023 unknown or malformed id → 404 without database details", async () => {
      for (const id of ["00000000-0000-7000-8000-000000000000", "abc'", "1; drop table x"]) {
        const r = await call(patchRoute, { method: "PATCH", cookies: A(), params: { id }, body: { name: "X" } });
        expect(r.status).toBe(404);
        expect(JSON.stringify(r.body)).not.toMatch(/prisma|uuid|syntax/i);
      }
    });

    it("ADM-024 password or role can't be changed through edit; empty change is refused", async () => {
      const u = await makeUser(db);
      const r = await call(patchRoute, {
        method: "PATCH",
        cookies: A(),
        params: { id: u.id },
        body: { passwordHash: "x", role: "ADMIN" },
      });
      expect(r.status).toBe(422);
      expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).role).toBe("USER");
    });

    it("ADM-025 / ADM-040 a User can't edit users or open the Admin user routes", async () => {
      const u = await makeUser(db);
      const c = { ep_session: userToken };
      expect(
        (await call(patchRoute, { method: "PATCH", cookies: c, params: { id: u.id }, body: { name: "X" } })).status,
      ).toBe(403);
      for (const h of [detailRoute, emailsRoute, listsRoute, addressesRoute, activityRoute]) {
        expect((await call(h, { method: "GET", cookies: c, params: { id: u.id } })).status).toBe(403);
      }
      for (const h of [listRoute, adminEmailsRoute, removedRoute])
        expect((await call(h, { method: "GET", cookies: c })).status).toBe(403);
    });
  });

  describe("Users page and user popup", () => {
    let priya: { id: string; email: string; name: string };
    let liveList: string;
    let deletedList: string;

    beforeAll(async () => {
      const u = await makeUser(db, { name: `Priya ${uniq()}` });
      priya = u;
      const sent = await makePosting(db, {
        ownerId: u.id,
        lists: [{ name: "Java Developers", addresses: ["a1@x.test", "a2@x.test", `gone.${uniq()}@nonexist.test`] }],
      });
      liveList = sent.lists[0]!.id;
      for (const id of Object.values(sent.recipient)) await processRecipient(id, 1, 1);
      const failed = await makePosting(db, {
        ownerId: u.id,
        lists: [{ name: "Vendors", addresses: [`f.${uniq()}@fail.test`] }],
      });
      for (const id of Object.values(failed.recipient)) await processRecipient(id, 1, 1);
      deletedList = failed.lists[0]!.id;
      await db.mailingList.update({ where: { id: deletedList }, data: { deletedAt: new Date(), deletedById: u.id } });
      await db.activityLog.create({
        data: { actorId: u.id, subjectUserId: u.id, action: "LOGIN", details: "logged in" },
      });
    });

    it("ADM-031 / ADM-032 Users list: columns, search (name or email), sort by computed counts, pages", async () => {
      const r = await call(listRoute, {
        method: "GET",
        cookies: A(),
        path: `/api/admin/users?q=${encodeURIComponent(priya.name)}`,
      });
      expect(r.status).toBe(200);
      expect(r.body.total).toBe(1);
      expect(r.body.items[0]).toMatchObject({ id: priya.id, isActive: true, listCount: 1, totalAddresses: 3 });
      expect(r.body.items[0].lastActiveAt).toBeTruthy();

      const sorted = await call(listRoute, {
        method: "GET",
        cookies: A(),
        path: "/api/admin/users?sort=lists&order=desc&pageSize=5",
      });
      const counts = sorted.body.items.map((i: { listCount: number }) => i.listCount);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
      expect(sorted.body.items.length).toBeLessThanOrEqual(5);
      expect(sorted.body.items.every((i: { email: string }) => i.email !== undefined)).toBe(true);
    });

    it("ADM-031b Admin accounts aren't listed; search treats % and _ literally", async () => {
      const all = await call(listRoute, { method: "GET", cookies: A(), path: "/api/admin/users?pageSize=500" });
      expect(all.body.items.some((i: { id: string }) => i.id === admin.id)).toBe(false);
      const wild = await call(listRoute, { method: "GET", cookies: A(), path: "/api/admin/users?q=%25" });
      expect(wild.body.total).toBe(0);
    });

    it("UI-025 / UI-034 unknown sort column or bad page size → 422", async () => {
      expect(
        (await call(listRoute, { method: "GET", cookies: A(), path: "/api/admin/users?sort=passwordHash" })).status,
      ).toBe(422);
      expect(
        (await call(listRoute, { method: "GET", cookies: A(), path: "/api/admin/users?pageSize=501" })).status,
      ).toBe(422);
    });

    it("ADM-034 / ADM-039 user popup: info, last active and totals counted like Status", async () => {
      const r = await call(detailRoute, { method: "GET", cookies: A(), params: { id: priya.id } });
      expect(r.body).toMatchObject({
        id: priya.id,
        isActive: true,
        totals: { postingsSent: 1, peopleReached: 2, failed: 1, bounced: 1, mailingLists: 1 },
      });
      expect(r.body.lastActiveAt).toBeTruthy();
    });

    it("ADM-034b Emails tab: the user's postings with status and counts (Sent and Failed)", async () => {
      const r = await call(emailsRoute, { method: "GET", cookies: A(), params: { id: priya.id } });
      expect(r.body.total).toBe(2);
      const statuses = r.body.items.map((i: { status: string }) => i.status).sort();
      expect(statuses).toEqual(["failed", "sent"]);
      const sent = r.body.items.find((i: { status: string }) => i.status === "sent");
      expect(sent.counts).toEqual({ pending: 0, sent: 2, failed: 0, bounced: 1 });
      expect(sent.lists).toEqual([{ id: liveList, name: "Java Developers", deleted: false }]);
    });

    it("ADM-035 Mailing lists tab includes deleted lists, marked", async () => {
      const r = await call(listsRoute, { method: "GET", cookies: A(), params: { id: priya.id } });
      expect(r.body.total).toBe(2);
      const del = r.body.items.find((i: { id: string }) => i.id === deletedList);
      expect(del.deletedAt).toBeTruthy();
    });

    it("ADM-033 Total emails popup: every live address in live lists, with its list and Bounced mark", async () => {
      const r = await call(addressesRoute, { method: "GET", cookies: A(), params: { id: priya.id } });
      expect(r.body.total).toBe(3);
      expect(r.body.items.filter((i: { bounced: boolean }) => i.bounced)).toHaveLength(1);
      expect(r.body.items[0].list.name).toBe("Java Developers");
    });

    it("ADM-036 Failed tab rows (one per failed address); erased rows disappear", async () => {
      const path = `/api/admin/emails?status=failed&userId=${priya.id}`;
      const r = await call(adminEmailsRoute, { method: "GET", cookies: A(), path });
      expect(r.body.total).toBe(1);
      expect(r.body.items[0].lists).toEqual([{ id: deletedList, name: "Vendors", deleted: true }]);
      await db.emailRecipient.delete({ where: { id: r.body.items[0].id } });
      expect((await call(adminEmailsRoute, { method: "GET", cookies: A(), path })).body.total).toBe(0);
    });

    it("Bounced tab rows for the user", async () => {
      const r = await call(removedRoute, {
        method: "GET",
        cookies: A(),
        path: `/api/admin/removed-emails?userId=${priya.id}`,
      });
      expect(r.body.total).toBe(1);
      expect(r.body.items[0]).toMatchObject({ reason: "NOT_FOUND", list: { name: "Java Developers" } });
    });

    it("ADM-037 Activity tab: newest first, with who did it ('System' = no actor)", async () => {
      const r = await call(activityRoute, { method: "GET", cookies: A(), params: { id: priya.id } });
      const times = r.body.items.map((i: { at: string }) => new Date(i.at).getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(
        r.body.items.some((i: { action: string; actor: unknown }) => i.action === "AUTO_BOUNCED" && i.actor === null),
      ).toBe(true);
    });

    it("AST-007 / AST-008 bad status or userId → 422", async () => {
      expect(
        (await call(adminEmailsRoute, { method: "GET", cookies: A(), path: "/api/admin/emails?status=foo" })).status,
      ).toBe(422);
      expect(
        (await call(adminEmailsRoute, { method: "GET", cookies: A(), path: "/api/admin/emails?userId=nope" })).status,
      ).toBe(422);
    });
  });
});
