import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import type { PrismaClient } from "@/generated/prisma/client";
import { appDb, makeUser, rawAsApp, rawAsOwner, uniq } from "../helpers/db";

/** Database rules from PRD §5 and §8 that are enforced by PostgreSQL itself (TC-09). */
describe("database rules", () => {
  let db: PrismaClient;
  let app: Client;
  let owner: Client;

  beforeAll(async () => {
    db = appDb();
    app = await rawAsApp();
    owner = await rawAsOwner();
  });
  afterAll(async () => {
    await db.$disconnect();
    await app.end();
    await owner.end();
  });

  it("DATA-001 migrations created the 11 PRD tables", async () => {
    const { rows } = await owner.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name <> '_prisma_migrations' order by 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "ActivityLog",
      "Email",
      "EmailMailingList",
      "EmailRecipient",
      "LoginCode",
      "MailingList",
      "MailingListEmail",
      "PasswordResetToken",
      "RemovedEmail",
      "Session",
      "User",
    ]);
  });

  describe("users", () => {
    it("DATA-002a email must be stored lower case without spaces", async () => {
      await expect(makeUser(db, { email: `Mixed.${uniq()}@Portal.test` })).rejects.toThrow();
      await expect(makeUser(db, { email: ` lead.${uniq()}@portal.test` })).rejects.toThrow();
    });

    it("DATA-002b the same email can't be used twice", async () => {
      const email = `dup.${uniq()}@portal.test`;
      await makeUser(db, { email });
      await expect(makeUser(db, { email })).rejects.toThrow(/Unique constraint/i);
    });

    it("DATA-002c blank names are refused", async () => {
      await expect(makeUser(db, { name: "   " })).rejects.toThrow();
    });
  });

  describe("mailing lists", () => {
    it("DATA-003 category unique per user among live lists, any case; reusable after delete; free for other users", async () => {
      const [a, b] = [await makeUser(db), await makeUser(db)];
      const first = await db.mailingList.create({ data: { userId: a.id, categoryName: "Java Developers" } });
      await expect(
        db.mailingList.create({ data: { userId: a.id, categoryName: "java developers" } }),
      ).rejects.toThrow();
      await db.mailingList.create({ data: { userId: b.id, categoryName: "Java Developers" } });

      await db.mailingList.update({ where: { id: first.id }, data: { deletedAt: new Date(), deletedById: a.id } });
      await db.mailingList.create({ data: { userId: a.id, categoryName: "JAVA DEVELOPERS" } });
    });

    it("DATA-005 soft-delete fields must be set together", async () => {
      const u = await makeUser(db);
      const l = await db.mailingList.create({ data: { userId: u.id, categoryName: `L ${uniq()}` } });
      await expect(db.mailingList.update({ where: { id: l.id }, data: { deletedAt: new Date() } })).rejects.toThrow();
    });

    it("DATA-004 address unique per list among live rows; re-addable after removal; must be lower case", async () => {
      const u = await makeUser(db);
      const l = await db.mailingList.create({ data: { userId: u.id, categoryName: `L ${uniq()}` } });
      const first = await db.mailingListEmail.create({ data: { mailingListId: l.id, email: "a@x.test" } });
      await expect(db.mailingListEmail.create({ data: { mailingListId: l.id, email: "a@x.test" } })).rejects.toThrow();
      await expect(db.mailingListEmail.create({ data: { mailingListId: l.id, email: "B@x.test" } })).rejects.toThrow();

      await db.mailingListEmail.update({ where: { id: first.id }, data: { deletedAt: new Date(), deletedById: u.id } });
      await db.mailingListEmail.create({ data: { mailingListId: l.id, email: "a@x.test" } });
    });

    it("DATA-004b bounce fields must be set together", async () => {
      const u = await makeUser(db);
      const l = await db.mailingList.create({ data: { userId: u.id, categoryName: `L ${uniq()}` } });
      await expect(
        db.mailingListEmail.create({ data: { mailingListId: l.id, email: "c@x.test", bouncedAt: new Date() } }),
      ).rejects.toThrow();
    });
  });

  describe("postings", () => {
    it("DATA-006 failed recipients can be erased by the app (hard delete); there is no deletedAt on EmailRecipient", async () => {
      const u = await makeUser(db);
      const e = await db.email.create({
        data: { userId: u.id, subject: "S", body: "<p>x</p>", bodyText: "x", recipientCount: 1 },
      });
      const r = await db.emailRecipient.create({ data: { emailId: e.id, toAddress: "f@x.test", status: "FAILED" } });
      await db.emailRecipient.delete({ where: { id: r.id } });
      expect(await db.emailRecipient.count({ where: { id: r.id } })).toBe(0);
      const cols = await owner.query(
        "select 1 from information_schema.columns where table_name='EmailRecipient' and column_name='deletedAt'",
      );
      expect(cols.rowCount).toBe(0);
    });

    it("DATA-007 recipientCount can't be negative and stays when recipients are erased", async () => {
      const u = await makeUser(db);
      await expect(
        db.email.create({ data: { userId: u.id, subject: "S", body: "b", bodyText: "b", recipientCount: -1 } }),
      ).rejects.toThrow();
      const e = await db.email.create({
        data: { userId: u.id, subject: "S", body: "b", bodyText: "b", recipientCount: 1 },
      });
      const r = await db.emailRecipient.create({ data: { emailId: e.id, toAddress: "g@x.test", status: "FAILED" } });
      await db.emailRecipient.delete({ where: { id: r.id } });
      expect((await db.email.findUniqueOrThrow({ where: { id: e.id } })).recipientCount).toBe(1);
    });

    it("DATA-006b the same address appears once per posting", async () => {
      const u = await makeUser(db);
      const e = await db.email.create({
        data: { userId: u.id, subject: "S", body: "b", bodyText: "b", recipientCount: 1 },
      });
      await db.emailRecipient.create({ data: { emailId: e.id, toAddress: "h@x.test" } });
      await expect(db.emailRecipient.create({ data: { emailId: e.id, toAddress: "h@x.test" } })).rejects.toThrow();
    });
  });

  describe("sign-in codes", () => {
    it("DATA-015 wrong-try counter can't go past 5", async () => {
      const u = await makeUser(db);
      const c = await db.loginCode.create({
        data: {
          userId: u.id,
          pendingTokenHash: uniq().padEnd(64, "0"),
          codeHash: "0".repeat(64),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      await expect(db.loginCode.update({ where: { id: c.id }, data: { attempts: 6 } })).rejects.toThrow();
    });
  });

  describe("activity log is append-only (PRD §5.4)", () => {
    let entryId: string;
    beforeAll(async () => {
      const u = await makeUser(db);
      entryId = (
        await db.activityLog.create({
          data: { actorId: u.id, subjectUserId: u.id, action: "LOGIN", details: "logged in" },
        })
      ).id;
    });

    it("ACT-004a / DATA-008a the app role has no UPDATE, DELETE or TRUNCATE rights", async () => {
      await expect(app.query(`update "ActivityLog" set details = 'x' where id = $1`, [entryId])).rejects.toThrow(
        /permission denied/,
      );
      await expect(app.query(`delete from "ActivityLog" where id = $1`, [entryId])).rejects.toThrow(
        /permission denied/,
      );
      await expect(app.query(`truncate "ActivityLog"`)).rejects.toThrow(/permission denied/);
    });

    it("ACT-004b / DATA-008b even the owner is stopped by the trigger", async () => {
      await expect(owner.query(`update "ActivityLog" set details = 'x' where id = $1`, [entryId])).rejects.toThrow(
        /append-only/,
      );
      await expect(owner.query(`delete from "ActivityLog" where id = $1`, [entryId])).rejects.toThrow(/append-only/);
      await expect(owner.query(`truncate "ActivityLog" cascade`)).rejects.toThrow(/append-only/);
    });

    it("ACT-004c entries can still be added and read", async () => {
      const { rows } = await app.query(`select details from "ActivityLog" where id = $1`, [entryId]);
      expect(rows[0]?.details).toBe("logged in");
    });
  });

  describe("least-privilege app role", () => {
    it("SEC-058a can't read or change Prisma's migration history", async () => {
      await expect(app.query(`select * from "_prisma_migrations"`)).rejects.toThrow(/permission denied/);
    });

    it("SEC-058b can't create, alter or drop tables", async () => {
      await expect(app.query(`create table evil (id int)`)).rejects.toThrow(/permission denied/);
      await expect(app.query(`alter table "User" add column evil int`)).rejects.toThrow(/must be owner/);
      await expect(app.query(`drop table "Session"`)).rejects.toThrow(/must be owner/);
    });

    it("SEC-058c is not a superuser and can't create roles or databases", async () => {
      const { rows } = await app.query<{ rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean }>(
        "select rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user",
      );
      expect(rows[0]).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false });
    });
  });
});
