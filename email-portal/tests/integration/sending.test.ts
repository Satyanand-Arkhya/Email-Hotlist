import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { processRecipient, RetryLater } from "@/server/sending/process";
import { enqueueRecipients, requeueStuck, sendQueue } from "@/server/sending/queue";
import { applyBounce } from "@/server/sending/bounce";
import { postingStatus } from "@/lib/posting-status";
import { startWorker } from "../../worker/worker";
import { appDb, makePosting, makeUser, uniq } from "../helpers/db";
import { getMessage, listMessages } from "../helpers/mailpit";

const addr = (domain = "portal.test") => `r.${uniq()}@${domain}`;

async function messagesTo(address: string) {
  return (await listMessages()).filter((m) => m.To.some((t) => t.Address === address));
}

async function counts(db: PrismaClient, emailId: string) {
  const rows = await db.emailRecipient.groupBy({ by: ["status"], where: { emailId }, _count: true });
  const c = { pending: 0, sent: 0, failed: 0, bounced: 0 };
  for (const r of rows) c[r.status.toLowerCase() as keyof typeof c] = r._count;
  return c;
}

describe("sending one recipient (PRD §5.3, F16)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = appDb();
  });
  afterAll(() => db.$disconnect());

  it("SEND-001 / POST-023 / POST-024 delivered: own copy, From = owner's name at the portal address, Reply-To = owner; HTML + text", async () => {
    const owner = await makeUser(db, { name: "Priya Raman" });
    const [a, b] = [addr(), addr()];
    const { email, recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a, b] }] });

    expect(await processRecipient(recipient[a]!, 1, 3)).toBe("sent");
    const row = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[a]! } });
    expect(row).toMatchObject({ status: "SENT", claimedAt: null, error: null, attempts: 1 });
    expect(row.sentAt).toBeInstanceOf(Date);
    expect(row.providerMessageId).toBeTruthy();

    const [summary] = await messagesTo(a);
    const msg = await getMessage(summary!.ID);
    expect(msg.To.map((t) => t.Address)).toEqual([a]); // no other recipients visible
    expect(msg.Cc ?? []).toEqual([]);
    expect(msg.Bcc ?? []).toEqual([]);
    // PRD §5.3: one verified sending address (MAIL_SYSTEM_FROM; alerts@arkhyatech.com in production).
    expect(msg.From).toEqual({ Name: "Priya Raman", Address: "no-reply@portal.test" });
    expect(msg.ReplyTo.map((r) => r.Address)).toEqual([owner.email]);
    expect(msg.Subject).toBe(email.subject);
    expect(msg.HTML).toContain("<strong>there</strong>");
    expect(msg.Text).toContain("Hello there");
  });

  it("SEND-001b a user name with commas, quotes or an address can't add a sender or reply address", async () => {
    const owner = await makeUser(db, { name: 'Evil, "Boss" <attacker@evil.example>' });
    const a = addr();
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a] }] });
    expect(await processRecipient(recipient[a]!, 1, 3)).toBe("sent");
    const msg = await getMessage((await messagesTo(a))[0]!.ID);
    expect(msg.From.Address).toBe("no-reply@portal.test");
    expect(msg.From.Name).toBe('Evil, "Boss" <attacker@evil.example>'); // shown as text, never as an address
    expect(msg.ReplyTo.map((r) => r.Address)).toEqual([owner.email]);
    expect(msg.To.map((t) => t.Address)).toEqual([a]);
  });

  it("SEND-003 address does not exist → Bounced; stays in every list it's in, marked Bounced; one RemovedEmail + log per list", async () => {
    const owner = await makeUser(db);
    const bad = addr("nonexist.test");
    const { email, lists, recipient } = await makePosting(db, {
      ownerId: owner.id,
      lists: [{ addresses: [bad, addr()] }, { addresses: [bad] }],
    });
    expect(email.recipientCount).toBe(2); // the duplicate address is sent to once
    expect(await processRecipient(recipient[bad]!, 1, 3)).toBe("bounced");

    const r = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[bad]! } });
    expect(r).toMatchObject({ status: "BOUNCED", error: "Address does not exist" });
    const rows = await db.mailingListEmail.findMany({ where: { email: bad } });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.deletedAt).toBeNull(); // never removed automatically
      expect(row.bounceReason).toBe("NOT_FOUND");
      expect(row.bouncedAt).toBeInstanceOf(Date);
    }
    const removed = await db.removedEmail.findMany({ where: { emailId: email.id } });
    expect(removed.map((x) => x.mailingListId).sort()).toEqual(lists.map((l) => l.id).sort());
    const log = await db.activityLog.findMany({ where: { subjectUserId: owner.id, action: "AUTO_BOUNCED" } });
    expect(log).toHaveLength(2);
    expect(log[0]!.actorId).toBeNull();
    expect(log[0]!.details).toMatch(/does not exist/);
    expect(await messagesTo(bad)).toHaveLength(0);
  });

  it("SEND-002 accepted then bounced → delivered once, then marked Bounced (mailbox bounced)", async () => {
    const owner = await makeUser(db);
    const b = addr("bounce.test");
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [b] }] });
    expect(await processRecipient(recipient[b]!, 1, 3)).toBe("bounced");
    expect((await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[b]! } })).status).toBe("BOUNCED");
    expect((await db.mailingListEmail.findFirstOrThrow({ where: { email: b } })).bounceReason).toBe("BOUNCED");
    // Regression (Phase 10): send details and the Bounced mark are saved together, never Sent in between.
    const saved = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[b]! } });
    expect(saved.sentAt).toBeInstanceOf(Date);
    expect(saved.providerMessageId).toBeTruthy();
  });

  it("SEND-002b accepted-and-bounced only applies to a recipient still waiting (no double marking)", async () => {
    const owner = await makeUser(db);
    const b = addr("bounce.test");
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [b] }] });
    await db.emailRecipient.update({ where: { id: recipient[b]! }, data: { status: "FAILED", error: "x" } });
    expect(await applyBounce(recipient[b]!, "BOUNCED", new Date(), { providerMessageId: "m-1" })).toBe(false);
    const r = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[b]! } });
    expect(r).toMatchObject({ status: "FAILED", sentAt: null, providerMessageId: null });
    expect(await db.removedEmail.count({ where: { email: b } })).toBe(0);
  });

  it("SEND-005 temporary failure: retried while tries remain, Failed with the reason on the last try", async () => {
    const owner = await makeUser(db);
    const f = addr("fail.test");
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [f] }] });
    await expect(processRecipient(recipient[f]!, 1, 3)).rejects.toBeInstanceOf(RetryLater);
    const mid = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[f]! } });
    expect(mid).toMatchObject({ status: "PENDING", claimedAt: null });
    expect(mid.error).toMatch(/busy/);
    await expect(processRecipient(recipient[f]!, 2, 3)).rejects.toBeInstanceOf(RetryLater);
    expect(await processRecipient(recipient[f]!, 3, 3)).toBe("failed");
    const done = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[f]! } });
    expect(done).toMatchObject({ status: "FAILED", attempts: 3 });
    expect(done.error).toBe("The recipient's mail server is busy (421). Try again later.");
  });

  it("SEND-011 permanent rejection (spam) → Failed at once, not retried", async () => {
    const owner = await makeUser(db);
    const p = addr("policy.test");
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [p] }] });
    expect(await processRecipient(recipient[p]!, 1, 3)).toBe("failed");
    expect((await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[p]! } })).error).toMatch(/spam/);
  });

  it("SEND-007 five workers on the same recipient at once → exactly one email", async () => {
    const owner = await makeUser(db);
    const a = addr();
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a] }] });
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => processRecipient(recipient[a]!, 1, 3)));
    expect(outcomes.filter((o) => o === "sent")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "skipped")).toHaveLength(4);
    await expect.poll(async () => (await messagesTo(a)).length).toBe(1);
  });

  it("SEND-007b an already-processed recipient is never sent again; an abandoned claim (> 10 min) is taken over", async () => {
    const owner = await makeUser(db);
    const [a, b, c] = [addr(), addr(), addr()];
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a, b, c] }] });
    await processRecipient(recipient[a]!, 1, 3);
    expect(await processRecipient(recipient[a]!, 1, 3)).toBe("skipped");

    await db.emailRecipient.update({
      where: { id: recipient[b]! },
      data: { claimedAt: new Date(Date.now() - 60_000) },
    });
    expect(await processRecipient(recipient[b]!, 1, 3)).toBe("skipped"); // someone is working on it
    await db.emailRecipient.update({
      where: { id: recipient[c]! },
      data: { claimedAt: new Date(Date.now() - 11 * 60_000) },
    });
    expect(await processRecipient(recipient[c]!, 1, 3)).toBe("sent"); // crashed worker's claim taken over
  });

  it("POST-010 / SEC-024 line breaks in the subject or sender name can't add email headers", async () => {
    const owner = await makeUser(db, { name: "Evil\r\nBcc: spy@evil.test" });
    const a = addr();
    const { recipient } = await makePosting(db, {
      ownerId: owner.id,
      subject: "Hello\r\nBcc: spy@evil.test",
      lists: [{ addresses: [a] }],
    });
    expect(await processRecipient(recipient[a]!, 1, 3)).toBe("sent");
    const msg = await getMessage((await messagesTo(a))[0]!.ID);
    expect(msg.Bcc ?? []).toEqual([]);
    expect(msg.To.map((t) => t.Address)).toEqual([a]);
    expect(msg.Subject).not.toMatch(/[\r\n]/);
    expect(await messagesTo("spy@evil.test")).toHaveLength(0);
  });
});

describe("background worker with the real queue", () => {
  let db: PrismaClient;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    db = appDb();
    await sendQueue().obliterate({ force: true });
    stop = startWorker().stop;
  });
  afterAll(async () => {
    await stop();
    await sendQueue().close();
    await db.$disconnect();
  });

  async function waitUntilDone(emailId: string) {
    await expect.poll(async () => (await counts(db, emailId)).pending, { timeout: 30_000, interval: 200 }).toBe(0);
    return counts(db, emailId);
  }

  it("SEND-004 / SEND-005 / SEND-008 a mixed posting finishes: delivered, retried-then-delivered, failed, bounced", async () => {
    const owner = await makeUser(db);
    const [ok, flaky, fail, gone, bounce] = [
      addr(),
      addr("flaky.test"),
      addr("fail.test"),
      addr("nonexist.test"),
      addr("bounce.test"),
    ];
    const { email, recipient } = await makePosting(db, {
      ownerId: owner.id,
      lists: [{ addresses: [ok, flaky, fail, gone, bounce] }],
    });
    await enqueueRecipients(Object.values(recipient));
    const c = await waitUntilDone(email.id);
    expect(c).toEqual({ pending: 0, sent: 2, failed: 1, bounced: 2 });
    expect(postingStatus(c)).toBe("sent"); // reached at least one person
    const flakyRow = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[flaky]! } });
    expect(flakyRow).toMatchObject({ status: "SENT", attempts: 2 });
    const failRow = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[fail]! } });
    expect(failRow).toMatchObject({ status: "FAILED", attempts: 3 });
  });

  it("SEND-008b nobody reached → the posting counts as Failed", async () => {
    const owner = await makeUser(db);
    const { email, recipient } = await makePosting(db, {
      ownerId: owner.id,
      lists: [{ addresses: [addr("policy.test"), addr("nonexist.test")] }],
    });
    await enqueueRecipients(Object.values(recipient));
    expect(postingStatus(await waitUntilDone(email.id))).toBe("failed");
  });

  it("SEND-012 queuing the same recipients twice sends each email once", async () => {
    const owner = await makeUser(db);
    const a = addr();
    const { email, recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a] }] });
    await Promise.all([enqueueRecipients([recipient[a]!]), enqueueRecipients([recipient[a]!])]);
    await waitUntilDone(email.id);
    await new Promise((r) => setTimeout(r, 500));
    expect(await messagesTo(a)).toHaveLength(1);
  });

  it("SEND-013 recipients that were saved but never queued are picked up by the safety net", async () => {
    const owner = await makeUser(db);
    const a = addr();
    const { email, recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [a] }] });
    await db.emailRecipient.update({
      where: { id: recipient[a]! },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    });
    expect(await requeueStuck()).toBeGreaterThanOrEqual(1);
    expect((await waitUntilDone(email.id)).sent).toBe(1);
  });
});
