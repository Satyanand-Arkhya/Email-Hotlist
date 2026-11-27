import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { GET as listMine, POST as createRoute } from "@/app/api/mailing-lists/route";
import { DELETE as deleteRoute, GET as oneRoute, PATCH as renameRoute } from "@/app/api/mailing-lists/[id]/route";
import { GET as addressesRoute, POST as addRoute } from "@/app/api/mailing-lists/[id]/emails/route";
import { DELETE as removeRoute } from "@/app/api/mailing-lists/[id]/emails/[emailId]/route";
import { GET as adminAddresses } from "@/app/api/admin/users/[id]/addresses/route";
import { GET as adminLists } from "@/app/api/admin/users/[id]/mailing-lists/route";
import { createSession } from "@/server/auth/session";
import { appDb, makeUser, uniq } from "../helpers/db";
import { call } from "../helpers/http";

describe("My mailing lists (PRD F11–F13, §5.2)", () => {
  let db: PrismaClient;
  let me: { id: string; c: Record<string, string> };
  let other: { id: string; c: Record<string, string> };
  let admin: Record<string, string>;

  beforeAll(async () => {
    db = appDb();
    const a = await makeUser(db);
    const b = await makeUser(db);
    me = { id: a.id, c: { ep_session: (await createSession(a.id)).token } };
    other = { id: b.id, c: { ep_session: (await createSession(b.id)).token } };
    admin = { ep_session: (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token };
  });
  afterAll(() => db.$disconnect());

  async function newList(name = `List ${uniq()}`, who = me) {
    const r = await call(createRoute, { cookies: who.c, body: { categoryName: name } });
    expect(r.status).toBe(201);
    return r.body as { id: string; name: string };
  }
  const add = (listId: string, content: string, format: "text" | "csv" = "text", fileName?: string, who = me) =>
    call(addRoute, { cookies: who.c, params: { id: listId }, body: { format, content, fileName } });

  describe("create, rename, delete", () => {
    it("ML-001 create → logged; ML-002 many lists, each with its address count", async () => {
      const l1 = await newList("Java Developers " + uniq());
      await newList();
      await add(l1.id, "a@x.com\nb@x.com");
      const r = await call(listMine, { method: "GET", cookies: me.c, path: "/api/mailing-lists?pageSize=500" });
      const row = r.body.items.find((i: { id: string }) => i.id === l1.id);
      expect(row).toMatchObject({ name: l1.name, addressCount: 2 });
      const log = await db.activityLog.findFirstOrThrow({ where: { entityId: l1.id, action: "LIST_CREATED" } });
      expect(log.actorId).toBe(me.id);
    });

    it("ML-003 / ML-004 / ML-005 names unique per user in any case; other users may reuse; reusable after delete", async () => {
      const name = `Vendors ${uniq()}`;
      const l = await newList(name);
      const dup = await call(createRoute, { cookies: me.c, body: { categoryName: name.toUpperCase() } });
      expect(dup.status).toBe(409);
      expect(dup.body.error.fields.categoryName).toBe("You already have a mailing list with this name.");
      await newList(name, other);
      await call(deleteRoute, { method: "DELETE", cookies: me.c, params: { id: l.id } });
      await newList(name);
    });

    it("ML-006 / ML-007 / ML-008 empty, too long or control characters → 422; HTML kept as text", async () => {
      for (const categoryName of ["   ", "x".repeat(101), "a\nb"]) {
        expect((await call(createRoute, { cookies: me.c, body: { categoryName } })).status).toBe(422);
      }
      const html = await newList(`<img src=x onerror=alert(1)> ${uniq()}`);
      expect(html.name).toContain("<img");
    });

    it("ML-009 / ML-010 rename (logged); renaming to a name in use is refused", async () => {
      const a = await newList();
      const b = await newList();
      const newName = `Renamed ${uniq()}`;
      const r = await call(renameRoute, {
        method: "PATCH",
        cookies: me.c,
        params: { id: a.id },
        body: { categoryName: newName },
      });
      expect(r.body.name).toBe(newName);
      expect(await db.activityLog.count({ where: { entityId: a.id, action: "LIST_RENAMED" } })).toBe(1);
      const clash = await call(renameRoute, {
        method: "PATCH",
        cookies: me.c,
        params: { id: a.id },
        body: { categoryName: b.name },
      });
      expect(clash.status).toBe(409);
    });

    it("ML-011 / ML-018 delete is soft: hidden from me, kept with who/when, the Admin still sees it; can't delete twice", async () => {
      const l = await newList();
      const r = await call(deleteRoute, { method: "DELETE", cookies: me.c, params: { id: l.id } });
      expect(r.status).toBe(200);
      const row = await db.mailingList.findUniqueOrThrow({ where: { id: l.id } });
      expect(row.deletedById).toBe(me.id);
      expect(row.deletedAt).toBeInstanceOf(Date);
      expect((await call(oneRoute, { method: "GET", cookies: me.c, params: { id: l.id } })).status).toBe(404);
      const mine = await call(listMine, { method: "GET", cookies: me.c, path: "/api/mailing-lists?pageSize=500" });
      expect(mine.body.items.some((i: { id: string }) => i.id === l.id)).toBe(false);
      const adminView = await call(adminLists, {
        method: "GET",
        cookies: admin,
        params: { id: me.id },
        path: "/x?pageSize=500",
      });
      expect(adminView.body.items.find((i: { id: string }) => i.id === l.id).deletedAt).toBeTruthy();
      expect((await call(deleteRoute, { method: "DELETE", cookies: me.c, params: { id: l.id } })).status).toBe(404);
      expect(await db.activityLog.count({ where: { entityId: l.id, action: "LIST_DELETED" } })).toBe(1);
    });
  });

  describe("only the owner", () => {
    it("ML-015 / ML-016 / ML-043 / ML-078 someone else's list: read, rename, delete, add, remove → 404", async () => {
      const theirs = await newList(undefined, other);
      await add(theirs.id, "t@x.com", "text", undefined, other);
      const addr = await db.mailingListEmail.findFirstOrThrow({ where: { mailingListId: theirs.id } });
      const p = { id: theirs.id };
      expect((await call(oneRoute, { method: "GET", cookies: me.c, params: p })).status).toBe(404);
      expect(
        (await call(renameRoute, { method: "PATCH", cookies: me.c, params: p, body: { categoryName: "Mine now" } }))
          .status,
      ).toBe(404);
      expect((await call(deleteRoute, { method: "DELETE", cookies: me.c, params: p })).status).toBe(404);
      expect((await add(theirs.id, "x@x.com")).status).toBe(404);
      expect((await call(addressesRoute, { method: "GET", cookies: me.c, params: p })).status).toBe(404);
      expect(
        (await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: theirs.id, emailId: addr.id } }))
          .status,
      ).toBe(404);
      const still = await db.mailingList.findUniqueOrThrow({ where: { id: theirs.id } });
      expect(still.deletedAt).toBeNull();
      expect(await db.mailingListEmail.count({ where: { mailingListId: theirs.id, deletedAt: null } })).toBe(1);
    });

    it("ML-079 an address id from a different list → 404", async () => {
      const a = await newList();
      const b = await newList();
      await add(b.id, "b@x.com");
      const addr = await db.mailingListEmail.findFirstOrThrow({ where: { mailingListId: b.id } });
      expect(
        (await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: a.id, emailId: addr.id } })).status,
      ).toBe(404);
    });

    it("ML-017 the Admin can't create or change lists (view only)", async () => {
      const l = await newList();
      expect((await call(createRoute, { cookies: admin, body: { categoryName: "Admin list" } })).status).toBe(403);
      expect(
        (
          await call(renameRoute, {
            method: "PATCH",
            cookies: admin,
            params: { id: l.id },
            body: { categoryName: "X" },
          })
        ).status,
      ).toBe(403);
      expect((await call(deleteRoute, { method: "DELETE", cookies: admin, params: { id: l.id } })).status).toBe(403);
      expect((await add(l.id, "a@x.com", "text", undefined, { id: "", c: admin })).status).toBe(403);
    });

    it("SEC-004a malformed ids → 404 without database details", async () => {
      for (const id of ["nope", "1 OR 1=1", "../../etc"]) {
        const r = await call(oneRoute, { method: "GET", cookies: me.c, params: { id } });
        expect(r.status).toBe(404);
      }
    });
  });

  describe("adding addresses", () => {
    it("ML-021…026 / ML-037 / ML-039 typed text: added, tidied, repeated and unreadable are reported; logged", async () => {
      const l = await newList();
      const r = await add(
        l.id,
        "Kira Bell <Kira.Bell@X.com>\nmailto:felix@x.com; a@x.com, A@X.COM\nmaria@@x.com\nno address",
      );
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        added: 3,
        invalidCount: 2,
        repeatedCount: 1,
        invalid: ["maria@@x.com", "no address"],
        repeated: ["a@x.com"],
        // A@X.COM is a repeat of a@x.com, so it is reported as repeated, not saved (and not "tidied").
        tidied: ["Kira.Bell@X.com → kira.bell@x.com"],
      });
      const rows = await db.mailingListEmail.findMany({ where: { mailingListId: l.id }, orderBy: { email: "asc" } });
      expect(rows.map((x) => [x.email, x.name])).toEqual([
        ["a@x.com", null],
        ["felix@x.com", null],
        ["kira.bell@x.com", "Kira Bell"],
      ]);
      const log = await db.activityLog.findFirstOrThrow({ where: { entityId: l.id, action: "ADDRESSES_ADDED" } });
      expect(log.details).toBe(`added 3 addresses to "${l.name}" by typing or pasting (3 skipped)`);
    });

    it("ML-034 / ML-035 already in the list → reported, not added; a removed address can be added again", async () => {
      const l = await newList();
      await add(l.id, "keep@x.com\ngone@x.com");
      const again = await add(l.id, "keep@x.com");
      expect(again.body).toMatchObject({ added: 0, repeatedCount: 1, repeated: ["keep@x.com"] });
      const gone = await db.mailingListEmail.findFirstOrThrow({ where: { mailingListId: l.id, email: "gone@x.com" } });
      await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: l.id, emailId: gone.id } });
      expect((await add(l.id, "gone@x.com")).body.added).toBe(1);
    });

    it("ML-038 empty input → 422 with a message", async () => {
      const l = await newList();
      const r = await add(l.id, "   \n ");
      expect(r.status).toBe(422);
      expect(r.body.error.fields.content).toBe("Paste or type at least one address.");
      expect((await add(l.id, "", "csv", "empty.csv")).body.error.fields.content).toBe("The file is empty.");
    });

    it("ML-061 / ML-064 CSV file: header skipped, names read, bad rows reported; logged with the file name", async () => {
      const l = await newList();
      const csv =
        'email,name\nkira@x.test,Kira Bell\n"Omar Haddad <OMAR@StackHire.test>",\nnot-an-email,Typo Row\nmaria@@x.test,Bad';
      const r = await add(l.id, csv, "csv", "contacts.csv");
      expect(r.body).toMatchObject({ added: 2, invalidCount: 2 });
      const log = await db.activityLog.findFirstOrThrow({ where: { entityId: l.id, action: "ADDRESSES_ADDED" } });
      expect(log.details).toContain("from the file contacts.csv");
    });

    it("ML-065 / ML-067 wrong file type or binary content is refused", async () => {
      const l = await newList();
      expect((await add(l.id, "a@x.com", "csv", "virus.exe")).status).toBe(422);
      expect((await add(l.id, "PNG\u0000\u0001binary", "csv", "photo.csv")).status).toBe(415);
    });

    it("ML-066 more than 20 MB → refused with a message; nothing added", async () => {
      const l = await newList();
      const big = "a@x.com\n".repeat(Math.ceil((21 * 1024 * 1024) / 8));
      const r = await add(l.id, big, "csv", "big.csv");
      expect(r.status).toBe(413);
      expect(r.body.error.message).toMatch(/more than 20 MB/);
      expect(await db.mailingListEmail.count({ where: { mailingListId: l.id } })).toBe(0);
    }, 60_000);

    it("ML-041 / ML-070 100,000 addresses in one go are added in batches", async () => {
      const l = await newList();
      const text = Array.from({ length: 100_000 }, (_, i) => `bulk${i}@bulk.test`).join("\n");
      const t0 = Date.now();
      const r = await add(l.id, text, "csv", "bulk.csv");
      expect(r.body.added).toBe(100_000);
      expect(Date.now() - t0).toBeLessThan(30_000);
      const list = await call(addressesRoute, {
        method: "GET",
        cookies: me.c,
        params: { id: l.id },
        path: "/x?pageSize=10&page=10000",
      });
      expect(list.body.total).toBe(100_000);
      expect(list.body.items).toHaveLength(10);
    }, 120_000);

    it("DATA-011 the same address added twice at the same moment is saved once", async () => {
      const l = await newList();
      const results = await Promise.all(Array.from({ length: 5 }, () => add(l.id, "race@x.com")));
      expect(results.reduce((n, r) => n + r.body.added, 0)).toBe(1);
      expect(
        await db.mailingListEmail.count({ where: { mailingListId: l.id, email: "race@x.com", deletedAt: null } }),
      ).toBe(1);
    });
  });

  describe("address list and removing", () => {
    it("ML-081 / ML-083 filter by email or name; counts include only live addresses", async () => {
      const l = await newList();
      await add(l.id, "Ann Lee <ann@x.com>\nbob@x.com\ncarl@y.com");
      const f = await call(addressesRoute, { method: "GET", cookies: me.c, params: { id: l.id }, path: "/x?q=ann" });
      expect(f.body.items.map((i: { email: string }) => i.email)).toEqual(["ann@x.com"]);
      const byName = await call(addressesRoute, {
        method: "GET",
        cookies: me.c,
        params: { id: l.id },
        path: "/x?q=lee",
      });
      expect(byName.body.total).toBe(1);
      const bob = await db.mailingListEmail.findFirstOrThrow({ where: { mailingListId: l.id, email: "bob@x.com" } });
      await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: l.id, emailId: bob.id } });
      expect((await call(oneRoute, { method: "GET", cookies: me.c, params: { id: l.id } })).body.addressCount).toBe(2);
    });

    it("ML-076 removing is soft, logged; the Admin's view of live addresses no longer counts it", async () => {
      const l = await newList();
      await add(l.id, "x1@x.com");
      const row = await db.mailingListEmail.findFirstOrThrow({ where: { mailingListId: l.id } });
      expect(
        (await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: l.id, emailId: row.id } })).status,
      ).toBe(200);
      const after = await db.mailingListEmail.findUniqueOrThrow({ where: { id: row.id } });
      expect(after.deletedById).toBe(me.id);
      expect(await db.activityLog.count({ where: { entityId: l.id, action: "ADDRESS_REMOVED" } })).toBe(1);
      const adminView = await call(adminAddresses, {
        method: "GET",
        cookies: admin,
        params: { id: me.id },
        path: "/x?q=x1@x.com",
      });
      expect(adminView.body.total).toBe(0);
      expect(
        (await call(removeRoute, { method: "DELETE", cookies: me.c, params: { id: l.id, emailId: row.id } })).status,
      ).toBe(404);
    });

    it("UI-025b unknown sort column for addresses → 422", async () => {
      const l = await newList();
      expect(
        (
          await call(addressesRoute, {
            method: "GET",
            cookies: me.c,
            params: { id: l.id },
            path: "/x?sort=deletedById",
          })
        ).status,
      ).toBe(422);
    });
  });
});
