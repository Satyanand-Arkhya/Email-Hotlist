import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { POST as webhook } from "@/app/api/webhooks/email-events/route";
import { SIGNATURE_HEADER, signWebhook } from "@/server/email/simulated";
import { processRecipient } from "@/server/sending/process";
import { appDb, makePosting, makeUser, uniq } from "../helpers/db";

const URL_ = "http://localhost:3000/api/webhooks/email-events";

function report(events: { id?: string; messageId: string; reason?: "BOUNCED" | "NOT_FOUND" }[]) {
  return JSON.stringify({
    events: events.map((e) => ({
      id: e.id ?? `evt_${uniq()}`,
      type: "bounce",
      messageId: e.messageId,
      reason: e.reason ?? "BOUNCED",
    })),
  });
}

async function post(body: string, signature?: string | null, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (signature) headers[SIGNATURE_HEADER] = signature;
  const res = await webhook(new NextRequest(URL_, { method: "POST", headers, body }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const sign = (body: string, t = Math.floor(Date.now() / 1000), secret = process.env.WEBHOOK_SECRET!) =>
  signWebhook(secret, body, t);

describe("bounce-report webhook (PRD §9.1, §9.2)", () => {
  let db: PrismaClient;
  let sent: { id: string; messageId: string; address: string };

  beforeAll(async () => {
    db = appDb();
    const owner = await makeUser(db);
    const address = `w.${uniq()}@portal.test`;
    const { recipient } = await makePosting(db, { ownerId: owner.id, lists: [{ addresses: [address] }] });
    await processRecipient(recipient[address]!, 1, 3);
    const row = await db.emailRecipient.findUniqueOrThrow({ where: { id: recipient[address]! } });
    sent = { id: row.id, messageId: row.providerMessageId!, address };
  });
  afterAll(() => db.$disconnect());

  it("SEND-022 unsigned report → 401, nothing changes", async () => {
    const r = await post(report([{ messageId: sent.messageId }]), null);
    expect(r.status).toBe(401);
    expect((await db.emailRecipient.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe("SENT");
  });

  it("SEND-023 wrong secret, tampered body or malformed signature → 401", async () => {
    const body = report([{ messageId: sent.messageId }]);
    expect((await post(body, sign(body, undefined, randomBytes(32).toString("hex")))).status).toBe(401);
    const tampered = body.replace("BOUNCED", "NOT_FOUND");
    expect((await post(tampered, sign(body))).status).toBe(401);
    for (const bad of ["t=abc,v1=xyz", "v1=" + "a".repeat(64), "garbage"])
      expect((await post(body, bad)).status).toBe(401);
    expect((await db.emailRecipient.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe("SENT");
  });

  it("SEND-024a a signature older than 5 minutes (or from the future) is refused", async () => {
    const body = report([{ messageId: sent.messageId }]);
    const now = Math.floor(Date.now() / 1000);
    expect((await post(body, sign(body, now - 301))).status).toBe(401);
    expect((await post(body, sign(body, now + 301))).status).toBe(401);
  });

  it("SEND-026 correctly signed but malformed or oversized → refused", async () => {
    const notJson = "{not json";
    expect((await post(notJson, sign(notJson))).status).toBe(401);
    const wrongShape = JSON.stringify({ events: [{ id: "x", type: "delivery", messageId: "m" }] });
    expect((await post(wrongShape, sign(wrongShape))).status).toBe(401);
    const huge = JSON.stringify({ pad: "x".repeat(300_000) });
    expect((await post(huge, sign(huge))).status).toBe(413);
  });

  it("SEND-025 a signed report about an unknown message is acknowledged and ignored", async () => {
    const body = report([{ messageId: `<unknown-${uniq()}@x>` }]);
    const r = await post(body, sign(body));
    expect(r).toEqual({ status: 200, body: { received: 1, applied: 0 } });
  });

  it("SEND-021 / SEND-024b a valid report marks the recipient Bounced once; the same report again does nothing", async () => {
    const body = report([{ id: `evt_${uniq()}`, messageId: sent.messageId, reason: "BOUNCED" }]);
    const first = await post(body, sign(body), { origin: "https://provider.example" }); // server-to-server: no same-site rule
    expect(first).toEqual({ status: 200, body: { received: 1, applied: 1 } });
    expect((await db.emailRecipient.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe("BOUNCED");
    const row = await db.mailingListEmail.findFirstOrThrow({ where: { email: sent.address } });
    expect(row).toMatchObject({ bounceReason: "BOUNCED", deletedAt: null });

    const replay = await post(body, sign(body));
    expect(replay).toEqual({ status: 200, body: { received: 1, applied: 0 } });
    expect(await db.removedEmail.count({ where: { email: sent.address } })).toBe(1);
  });

  it("SEND-027 a signed-in browser without a signature can't use it", async () => {
    const body = report([{ messageId: sent.messageId }]);
    expect((await post(body, null, { cookie: "ep_session=whatever" })).status).toBe(401);
  });
});
