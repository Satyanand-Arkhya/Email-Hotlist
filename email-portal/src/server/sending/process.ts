import "server-only";
import { db } from "../db";
import { PermanentSendError, RecipientRejectedError, TemporarySendError, emailSender } from "../email/sender";
import { logger } from "../logger";
import { systemMailbox } from "../email/system-mailbox";
import { env } from "../env";
import { isAllowed, parseAllowlist } from "@/lib/test-recipients";
import { applyBounce } from "./bounce";

/** A claim older than this is treated as abandoned (worker crashed before sending) and may be taken over. */
export const STALE_CLAIM_MS = 10 * 60_000;

export type ProcessOutcome = "sent" | "bounced" | "failed" | "skipped";

/** Thrown to tell the queue to try this recipient again later (with back-off). */
export class RetryLater extends Error {
  override name = "RetryLater";
}

/**
 * Sends one posting to one recipient (PRD §5.3): each person gets their own copy; the From address and name
 * are the posting owner's. Safe to call more than once for the same recipient: only a PENDING recipient that
 * isn't already being sent (claimed) is processed, so two workers never send the same email.
 *
 * Outcomes: delivered → SENT · address rejected → BOUNCED · temporary problem → retried (RetryLater), and
 * FAILED once `attempt` reaches `maxAttempts` · permanent rejection → FAILED at once.
 */
export async function processRecipient(
  recipientId: string,
  attempt: number,
  maxAttempts: number,
): Promise<ProcessOutcome> {
  const now = new Date();
  const claim = await db.emailRecipient.updateMany({
    where: {
      id: recipientId,
      status: "PENDING",
      OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } }],
    },
    data: { claimedAt: now, attempts: { increment: 1 } },
  });
  if (claim.count === 0) return "skipped";

  const r = await db.emailRecipient.findUniqueOrThrow({
    where: { id: recipientId },
    include: { email: { include: { user: { select: { name: true, email: true } } } } },
  });

  // Test mode, second guard: never send to an address that isn't on the test list (PRD §5.3 test sending).
  const allow = env().SEND_TEST_ALLOWLIST ? parseAllowlist(env().SEND_TEST_ALLOWLIST!) : null;
  if (allow && !isAllowed(r.toAddress, allow)) {
    await db.emailRecipient.updateMany({
      where: { id: r.id, status: "PENDING" },
      data: { status: "FAILED", error: "Not sent: test mode allows only addresses on the test list.", claimedAt: null },
    });
    return "failed";
  }

  try {
    const result = await emailSender().send({
      to: r.toAddress,
      // One verified sending address for everyone (PRD §5.3): the user's name is shown, and replies go to them.
      from: { name: r.email.user.name, address: systemMailbox().address },
      replyTo: r.email.user.email,
      subject: r.email.subject,
      text: r.email.bodyText,
      html: r.email.body,
      idempotencyKey: r.id,
    });
    if (result.simulatedBounce) {
      // Accepted and bounced in one reply: saved in one step (see applyBounce).
      await applyBounce(r.id, result.simulatedBounce, new Date(), { providerMessageId: result.messageId || null });
      return "bounced";
    }
    await db.emailRecipient.updateMany({
      where: { id: r.id, status: "PENDING" },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: result.messageId || null,
        claimedAt: null,
        error: null,
      },
    });
    return "sent";
  } catch (err) {
    if (err instanceof RecipientRejectedError) {
      await applyBounce(r.id, err.reason);
      return "bounced";
    }
    const message =
      err instanceof TemporarySendError || err instanceof PermanentSendError
        ? err.message
        : "Sending failed for an unexpected reason.";
    if (!(err instanceof TemporarySendError) && !(err instanceof PermanentSendError)) {
      logger().error({ err, recipientId }, "unexpected send error");
    }
    if (err instanceof PermanentSendError || attempt >= maxAttempts) {
      await db.emailRecipient.updateMany({
        where: { id: r.id, status: "PENDING" },
        data: { status: "FAILED", error: message.slice(0, 1000), claimedAt: null },
      });
      return "failed";
    }
    // Release the claim so the retry can take it.
    await db.emailRecipient.updateMany({
      where: { id: r.id, status: "PENDING" },
      data: { claimedAt: null, error: message.slice(0, 1000) },
    });
    throw new RetryLater(message);
  }
}
