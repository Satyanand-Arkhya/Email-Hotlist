import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { safeEqualHex } from "../crypto";
import {
  PermanentSendError,
  RecipientRejectedError,
  TemporarySendError,
  WebhookAuthError,
  type BounceEvent,
  type EmailSender,
  type OutgoingEmail,
  type SendResult,
} from "./types";

/**
 * Development and test provider (never allowed on a public server). Real addresses go to Mailpit through SMTP;
 * these test domains produce each outcome the real provider can report:
 *   *@nonexist.test → rejected straight away: address does not exist (Bounced)
 *   *@bounce.test   → accepted, then bounces (Bounced, as a bounce report would say)
 *   *@fail.test     → temporary failure every time (retried, then Failed)
 *   *@flaky.test    → temporary failure the first time, then delivered
 *   *@policy.test   → rejected as spam (Failed, not retried)
 * Its bounce reports are signed like a real provider's: header `x-portal-signature: t=<unix seconds>,v1=<hex>`
 * with v1 = HMAC-SHA256(WEBHOOK_SECRET, "<t>.<raw body>").
 */
export const SIGNATURE_HEADER = "x-portal-signature";
/** Reports older (or further in the future) than this are refused, so captured reports can't be replayed later. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

const flakySeen = new Set<string>();

const reportSchema = z.object({
  events: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        type: z.literal("bounce"),
        messageId: z.string().min(1).max(255),
        reason: z.enum(["BOUNCED", "NOT_FOUND"]),
      }),
    )
    .min(1)
    .max(1000),
});

export function signWebhook(secret: string, rawBody: string, timestamp: number): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

export class SimulatedSender implements EmailSender {
  constructor(
    private readonly inner: EmailSender,
    private readonly secret: string,
  ) {}

  async send(m: OutgoingEmail): Promise<SendResult> {
    const domain = m.to.split("@")[1]?.toLowerCase() ?? "";
    switch (domain) {
      case "nonexist.test":
        throw new RecipientRejectedError("NOT_FOUND", "Address does not exist");
      case "fail.test":
        throw new TemporarySendError("The recipient's mail server is busy (421). Try again later.");
      case "policy.test":
        throw new PermanentSendError("Message rejected: flagged as spam by the mail server.");
      case "flaky.test":
        if (!flakySeen.has(m.to)) {
          flakySeen.add(m.to);
          throw new TemporarySendError("The mail server didn't respond. Try again later.");
        }
        break;
    }
    const result = await this.inner.send(m);
    return domain === "bounce.test" ? { ...result, simulatedBounce: "BOUNCED" } : result;
  }

  readWebhook(headers: Headers, rawBody: string, now = new Date()): BounceEvent[] {
    const header = headers.get(SIGNATURE_HEADER) ?? "";
    const parts = Object.fromEntries(
      header.split(",").map((p) => {
        const i = p.indexOf("=");
        return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
      }),
    );
    const t = Number(parts.t);
    if (!Number.isInteger(t) || !/^[0-9a-f]{64}$/.test(parts.v1 ?? ""))
      throw new WebhookAuthError("Missing or malformed signature");
    if (Math.abs(now.getTime() / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS)
      throw new WebhookAuthError("Signature too old");
    const expected = signWebhook(this.secret, rawBody, t).split("v1=")[1]!;
    if (!safeEqualHex(expected, parts.v1!)) throw new WebhookAuthError("Bad signature");

    let data: unknown;
    try {
      data = JSON.parse(rawBody);
    } catch {
      throw new WebhookAuthError("Body is not JSON");
    }
    const parsed = reportSchema.safeParse(data);
    if (!parsed.success) throw new WebhookAuthError("Unexpected report format");
    return parsed.data.events.map((e) => ({ id: e.id, providerMessageId: e.messageId, reason: e.reason }));
  }
}
