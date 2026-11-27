import "server-only";
import { db } from "../db";
import { logActivity } from "../activity";
import type { BounceReason } from "../email/sender";

const REASON_TEXT: Record<BounceReason, string> = {
  BOUNCED: "Mailbox bounced",
  NOT_FOUND: "Address does not exist",
};

/**
 * Marks one recipient Bounced (PRD F16, §5.3): the address stays in its mailing lists, marked Bounced, gets a
 * RemovedEmail row per list (Status › Bounced) and an AUTO_BOUNCED activity entry. Used by the worker (rejected
 * straight away) and by the bounce-report webhook (bounced later). Runs once per recipient: repeats do nothing.
 *
 * `accepted` is for a provider that accepted the email and reported the bounce in the same reply: the send
 * details and the Bounced mark are saved together, so no screen ever sees the recipient briefly as Delivered.
 */
export async function applyBounce(
  recipientId: string,
  reason: BounceReason,
  now = new Date(),
  accepted?: { providerMessageId: string | null },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const r = await tx.emailRecipient.findUnique({
      where: { id: recipientId },
      include: { email: { select: { id: true, userId: true, mailingLists: { select: { mailingListId: true } } } } },
    });
    if (!r) return false;
    const marked = await tx.emailRecipient.updateMany({
      // When the worker records its own send, only a recipient still waiting counts (same rule as Sent).
      where: { id: recipientId, status: accepted ? "PENDING" : { not: "BOUNCED" } },
      data: {
        status: "BOUNCED",
        error: REASON_TEXT[reason],
        claimedAt: null,
        ...(accepted ? { sentAt: now, providerMessageId: accepted.providerMessageId } : {}),
      },
    });
    if (marked.count === 0) return false;

    const listIds = r.email.mailingLists.map((l) => l.mailingListId);
    const rows = await tx.mailingListEmail.findMany({
      where: { mailingListId: { in: listIds }, email: r.toAddress, deletedAt: null },
      include: { mailingList: { select: { categoryName: true } } },
    });
    for (const row of rows) {
      await tx.mailingListEmail.update({ where: { id: row.id }, data: { bouncedAt: now, bounceReason: reason } });
      await tx.removedEmail.create({
        data: {
          userId: r.email.userId,
          mailingListId: row.mailingListId,
          email: r.toAddress,
          reason,
          emailId: r.email.id,
          removedAt: now,
        },
      });
      await logActivity(
        {
          actorId: null,
          subjectUserId: r.email.userId,
          action: "AUTO_BOUNCED",
          details: `marked ${r.toAddress} in "${row.mailingList.categoryName}" as bounced (${REASON_TEXT[reason].toLowerCase()})`,
          entityType: "Email",
          entityId: r.email.id,
        },
        tx,
      );
    }
    return true;
  });
}
