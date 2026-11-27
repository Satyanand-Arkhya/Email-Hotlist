import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { POST as postRoute } from "@/app/api/emails/route";
import { createSession } from "@/server/auth/session";
import { resetEnvCacheForTests } from "@/server/env";
import { processRecipient } from "@/server/sending/process";
import { sendQueue } from "@/server/sending/queue";
import { appDb, makePosting, makeUser, uniq } from "../helpers/db";
import { call } from "../helpers/http";
import { listMessages } from "../helpers/mailpit";

/**
 * Test sending (e.g. with Microsoft 365): SEND_TEST_ALLOWLIST and SEND_TEST_MAX_RECIPIENTS.
 * Turned on for this file only; the settings are restored afterwards.
 */
describe("test mode: only approved addresses, at most N people per posting", () => {
  let db: PrismaClient;
  let me: { id: string; c: Record<string, string> };
  const ok = { subject: "Test-mode post", body: "<p>Hello</p>" };
  const tag = uniq();
  const allowed = (n: number) => `ok${n}.${tag}@approved.test`;

  async function list(addresses: string[]) {
    const l = await db.mailingList.create({ data: { userId: me.id, categoryName: `T ${uniq()}` } });
    for (const email of addresses) await db.mailingListEmail.create({ data: { mailingListId: l.id, email } });
    return l.id;
  }
  const post = (listIds: string[]) => call(postRoute, { cookies: me.c, body: { ...ok, mailingListIds: listIds } });
  const postingsCount = () => db.email.count({ where: { userId: me.id } });
  const jobs = async () =>
    Object.values(await sendQueue().getJobCounts("waiting", "delayed", "prioritized")).reduce((a, b) => a + b, 0);

  beforeAll(async () => {
    process.env.SEND_TEST_ALLOWLIST = `${allowed(1)}, ${allowed(2)}, ${allowed(3)}, ${allowed(4)}, ${allowed(5)}, @team.approved.test`;
    process.env.SEND_TEST_MAX_RECIPIENTS = "4";
    resetEnvCacheForTests();
    db = appDb();
    const u = await makeUser(db);
    me = { id: u.id, c: { ep_session: (await createSession(u.id)).token } };
  });
  afterAll(async () => {
    delete process.env.SEND_TEST_ALLOWLIST;
    delete process.env.SEND_TEST_MAX_RECIPIENTS;
    resetEnvCacheForTests();
    await sendQueue().obliterate({ force: true });
    await sendQueue().close();
    await db.$disconnect();
  });

  it("POST-060 up to 4 approved people (addresses or the approved domain): posted and queued", async () => {
    await sendQueue().obliterate({ force: true });
    const r = await post([await list([allowed(1), allowed(2), allowed(3), `x.${tag}@team.approved.test`])]);
    expect(r.status).toBe(201);
    expect(r.body.recipientCount).toBe(4);
    expect(await jobs()).toBe(4);
  });

  it("POST-061 more than 4 people: refused with the reason; nothing saved or queued", async () => {
    await sendQueue().obliterate({ force: true });
    const before = await postingsCount();
    const r = await post([await list([1, 2, 3, 4, 5].map(allowed))]);
    expect(r.status).toBe(422);
    expect(r.body.error.fields.mailingLists).toBe(
      "Test mode: a posting can go to at most 4 people; this one would go to 5.",
    );
    expect(await postingsCount()).toBe(before);
    expect(await db.emailRecipient.count({ where: { toAddress: allowed(5) } })).toBe(0);
    expect(await jobs()).toBe(0);
  });

  it("POST-062 any address not on the test list: refused, naming a few of them; nothing saved or queued", async () => {
    await sendQueue().obliterate({ force: true });
    const before = await postingsCount();
    const outsider = `real.person.${tag}@customer.com`;
    const lookalike = `x.${tag}@approved.test.evil.com`;
    const r = await post([await list([allowed(1), outsider, lookalike])]);
    expect(r.status).toBe(422);
    const msg = r.body.error.fields.mailingLists as string;
    expect(msg).toMatch(/^Test mode: 2 addresses aren't on the test list \(/);
    expect(msg).toContain(outsider);
    expect(msg).toContain(lookalike);
    expect(await postingsCount()).toBe(before);
    expect(await jobs()).toBe(0);
  });

  it("POST-063 the check counts each person once across lists (duplicates don't push over the limit)", async () => {
    const a = await list([allowed(1), allowed(2)]);
    const b = await list([allowed(2), allowed(3), allowed(4)]);
    const r = await post([a, b]);
    expect(r.status).toBe(201);
    expect(r.body.recipientCount).toBe(4);
  });

  it("SEND-043 second guard: the sender never sends to an address off the test list, even if one got queued", async () => {
    const outsider = `slipped.${tag}@customer.com`;
    const { recipient } = await makePosting(db, { ownerId: me.id, lists: [{ addresses: [outsider] }] });
    expect(await processRecipient(recipient[outsider]!, 1, 3)).toBe("failed");
    const row = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[outsider]! } });
    expect(row).toMatchObject({
      status: "FAILED",
      error: "Not sent: test mode allows only addresses on the test list.",
    });
    expect((await listMessages()).some((m) => m.To.some((t) => t.Address === outsider))).toBe(false);
  });

  it("SEND-044 an approved address is sent normally in test mode", async () => {
    const a = allowed(3);
    const { recipient } = await makePosting(db, { ownerId: me.id, lists: [{ addresses: [a] }] });
    expect(await processRecipient(recipient[a]!, 1, 3)).toBe("sent");
  });
});
