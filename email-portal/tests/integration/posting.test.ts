import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { POST as postRoute } from "@/app/api/emails/route";
import { GET as countRoute } from "@/app/api/emails/recipient-count/route";
import { createSession } from "@/server/auth/session";
import { sendQueue } from "@/server/sending/queue";
import { appDb, makeUser, uniq } from "../helpers/db";
import { call } from "../helpers/http";

describe("Posting (PRD F14, §5.3)", () => {
  let db: PrismaClient;
  let me: { id: string; c: Record<string, string> };
  let admin: Record<string, string>;
  let L1: string;
  let L2: string;
  let empty: string;
  let deleted: string;
  let theirs: string;

  async function list(userId: string, addresses: string[], name = `L ${uniq()}`) {
    const l = await db.mailingList.create({ data: { userId, categoryName: name } });
    for (const email of addresses) await db.mailingListEmail.create({ data: { mailingListId: l.id, email } });
    return l.id;
  }

  beforeAll(async () => {
    db = appDb();
    const u = await makeUser(db, { name: "Priya Raman" });
    me = { id: u.id, c: { ep_session: (await createSession(u.id)).token } };
    admin = { ep_session: (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token };
    L1 = await list(u.id, ["a@x.com", "b@x.com", "dup@x.com"]);
    L2 = await list(u.id, ["dup@x.com", "c@bounce.test", "d@nonexist.test"]);
    empty = await list(u.id, []);
    deleted = await list(u.id, ["gone@x.com"]);
    await db.mailingList.update({ where: { id: deleted }, data: { deletedAt: new Date(), deletedById: u.id } });
    // A removed address and a bounced address in L2.
    const removed = await db.mailingListEmail.create({ data: { mailingListId: L2, email: "removed@x.com" } });
    await db.mailingListEmail.update({ where: { id: removed.id }, data: { deletedAt: new Date(), deletedById: u.id } });
    await db.mailingListEmail.updateMany({
      where: { mailingListId: L2, email: "c@bounce.test" },
      data: { bouncedAt: new Date(), bounceReason: "BOUNCED" },
    });
    theirs = await list((await makeUser(db)).id, ["their@x.com"]);
  });
  afterAll(async () => {
    await sendQueue().close();
    await db.$disconnect();
  });

  const send = (body: Record<string, unknown>, cookies = me.c) => call(postRoute, { cookies, body });
  const ok = { subject: "Open roles this week", body: "<p>Hello <strong>team</strong></p>" };

  it("POST-021 / POST-022 / SEND-006 send to two lists: one email per address (duplicate once, bounced included, removed excluded); logged; queued", async () => {
    const r = await send({ ...ok, mailingListIds: [L1, L2] });
    expect(r.status).toBe(201);
    expect(r.body.recipientCount).toBe(5); // a, b, dup (once), c@bounce (bounced: still included), d@nonexist
    const email = await db.email.findUniqueOrThrow({
      where: { id: r.body.id },
      include: { recipients: true, mailingLists: true },
    });
    expect(email.userId).toBe(me.id);
    expect(email.sendToAll).toBe(false);
    expect(email.mailingLists.map((m) => m.mailingListId).sort()).toEqual([L1, L2].sort());
    expect(email.recipients.map((x) => x.toAddress).sort()).toEqual([
      "a@x.com",
      "b@x.com",
      "c@bounce.test",
      "d@nonexist.test",
      "dup@x.com",
    ]);
    expect(email.recipients.every((x) => x.status === "PENDING")).toBe(true);
    const log = await db.activityLog.findFirstOrThrow({ where: { entityId: email.id, action: "EMAIL_SENT" } });
    expect(log.details).toMatch(/^sent "Open roles this week" to ".+", ".+" \(5 people\)$/);
    for (const rec of email.recipients) expect(await sendQueue().getJob(rec.id)).toBeTruthy();
  });

  it("POST-005 / ML-014 send to All: every live list, deleted lists left out", async () => {
    const r = await send({ ...ok, sendToAll: true });
    expect(r.status).toBe(201);
    const email = await db.email.findUniqueOrThrow({
      where: { id: r.body.id },
      include: { mailingLists: true, recipients: true },
    });
    expect(email.sendToAll).toBe(true);
    const linked = email.mailingLists.map((m) => m.mailingListId);
    expect(linked).toEqual(expect.arrayContaining([L1, L2, empty]));
    expect(linked).not.toContain(deleted);
    expect(email.recipients.map((x) => x.toAddress)).not.toContain("gone@x.com");
  });

  it("POST-002 the From can't be set: extra fields are ignored and the posting belongs to the signed-in user", async () => {
    const other = await makeUser(db);
    const r = await send({ ...ok, mailingListIds: [L1], from: "ceo@evil.test", userId: other.id, recipientCount: 1 });
    const email = await db.email.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(email.userId).toBe(me.id);
    expect(email.recipientCount).toBe(3);
  });

  it("POST-025 / POST-027 the stored message is the cleaned HTML, with a plain-text version", async () => {
    const r = await send({
      ...ok,
      mailingListIds: [L1],
      body: '<p onclick="x()">Hi <script>alert(1)</script><a href="javascript:alert(1)">bad</a> <a href="https://ok.test">good</a></p>',
    });
    const email = await db.email.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(email.body).toBe(
      '<p>Hi <a>bad</a> <a href="https://ok.test" target="_blank" rel="noopener noreferrer">good</a></p>',
    );
    expect(email.bodyText).toBe("Hi bad good [https://ok.test]");
  });

  it("POST-006 / POST-034 lists: none, or both lists and All → 422; nothing created", async () => {
    const before = await db.email.count({ where: { userId: me.id } });
    expect((await send({ ...ok })).body.error.fields.mailingLists).toBe("Pick at least one mailing list.");
    expect((await send({ ...ok, mailingListIds: [] })).status).toBe(422);
    expect((await send({ ...ok, sendToAll: true, mailingListIds: [L1] })).body.error.fields.mailingLists).toBe(
      "Choose some mailing lists or All, not both.",
    );
    expect(await db.email.count({ where: { userId: me.id } })).toBe(before);
  });

  it("POST-007 / POST-008 / POST-009 / POST-010 subject and message rules", async () => {
    const t = { mailingListIds: [L1] };
    expect((await send({ ...t, subject: "  ", body: ok.body })).body.error.fields.subject).toBe("Enter a subject.");
    expect((await send({ ...t, subject: "x".repeat(201), body: ok.body })).body.error.fields.subject).toBe(
      "Use at most 200 characters.",
    );
    expect((await send({ ...t, subject: "Hi\r\nBcc: x@evil.test", body: ok.body })).status).toBe(422);
    expect((await send({ ...t, subject: ok.subject, body: "<p></p><p><br></p>" })).body.error.fields.body).toBe(
      "Write a message.",
    );
    expect(
      (await send({ ...t, subject: ok.subject, body: "<script>only script</script>" })).body.error.fields.body,
    ).toBe("Write a message.");
  });

  it("POST-036 a message over 1 MB is refused", async () => {
    const r = await send({ mailingListIds: [L1], subject: ok.subject, body: "<p>" + "x".repeat(1024 * 1024) + "</p>" });
    expect([413, 422]).toContain(r.status);
  });

  it("POST-012 lists with no addresses → 422 'No one to send to'; nothing created", async () => {
    const before = await db.email.count({ where: { userId: me.id } });
    const r = await send({ ...ok, mailingListIds: [empty] });
    expect(r.status).toBe(422);
    expect(r.body.error.fields.mailingLists).toBe("No one to send to: the chosen mailing lists have no addresses.");
    expect(await db.email.count({ where: { userId: me.id } })).toBe(before);
  });

  it("POST-031 / ML-013 / POST-033 someone else's list, a deleted list or a malformed id → refused, nothing created", async () => {
    const before = await db.email.count();
    expect((await send({ ...ok, mailingListIds: [L1, theirs] })).status).toBe(404);
    expect((await send({ ...ok, mailingListIds: [deleted] })).status).toBe(404);
    expect((await send({ ...ok, mailingListIds: ["not-a-uuid"] })).status).toBe(422);
    expect(await db.email.count()).toBe(before);
  });

  it("POST-032 the Admin can't send", async () => {
    expect((await send({ ...ok, sendToAll: true }, admin)).status).toBe(403);
  });

  it("POST-004 / POST-003 live recipient count: distinct addresses; one list, several, All", async () => {
    const get = (qs: string) =>
      call(countRoute, { method: "GET", cookies: me.c, path: `/api/emails/recipient-count?${qs}` });
    expect((await get(`listIds=${L1}`)).body).toEqual({ count: 3 });
    expect((await get(`listIds=${L1},${L2}`)).body).toEqual({ count: 5 });
    expect((await get("all=true")).body).toEqual({ count: 5 });
    expect((await get("")).body).toEqual({ count: 0 });
    expect((await get(`listIds=${theirs}`)).status).toBe(404);
    expect((await get("listIds=nope")).status).toBe(422);
  });
});
