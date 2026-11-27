/**
 * The single counting rule every screen uses (PRD §5.3), so user Status, Admin dashboard, the Admin's user popup
 * and Admin Status always agree:
 * - "sending": at least one recipient is still waiting
 * - "sent":    at least one person was reached (even if others failed or bounced)
 * - "failed":  nobody got it
 */
export type PostingStatus = "sending" | "sent" | "failed";

export interface RecipientCounts {
  pending: number;
  sent: number;
  failed: number;
  bounced: number;
}

export function postingStatus(c: RecipientCounts): PostingStatus {
  if (c.pending > 0) return "sending";
  if (c.sent > 0) return "sent";
  return "failed";
}

/** Shown on the Sent tab, for example "5 of 10 reached · 3 failed · 2 bounced". */
export function reachedSummary(c: RecipientCounts, recipientCount: number): string {
  const parts = [`${c.sent} of ${recipientCount} reached`];
  if (c.failed) parts.push(`${c.failed} failed`);
  if (c.bounced) parts.push(`${c.bounced} bounced`);
  if (c.pending) parts.push(`${c.pending} waiting`);
  return parts.join(" · ");
}
