import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { listPostings } from "../queries/postings";

/**
 * Admin Dashboard (PRD F7): totals, Needs attention. "Emails sent" counts only postings in Sent (reached at least
 * one person, or still sending — PRD §5.3). Failed and bounced are addresses (one per row), like the Status tabs.
 * Users at a glance comes from the Users list query (with each user's sent and failed counts).
 */
export async function dashboardTotals() {
  const [row] = await db.$queryRaw<
    {
      users: number;
      activeUsers: number;
      mailingLists: number;
      addresses: number;
      emailsSent: number;
      peopleReached: number;
      failedAddresses: number;
      postingsWithFailures: number;
      bouncedAddresses: number;
    }[]
  >(Prisma.sql`
    SELECT
      (SELECT count(*)::int FROM "User" WHERE role = 'USER') AS users,
      (SELECT count(*)::int FROM "User" WHERE role = 'USER' AND "isActive") AS "activeUsers",
      (SELECT count(*)::int FROM "MailingList" WHERE "deletedAt" IS NULL) AS "mailingLists",
      (SELECT count(*)::int FROM "MailingListEmail" a JOIN "MailingList" l ON l.id = a."mailingListId"
         WHERE a."deletedAt" IS NULL AND l."deletedAt" IS NULL) AS addresses,
      (SELECT count(*)::int FROM "Email" e WHERE EXISTS (
         SELECT 1 FROM "EmailRecipient" r WHERE r."emailId" = e.id AND r.status IN ('SENT','PENDING'))) AS "emailsSent",
      (SELECT count(*)::int FROM "EmailRecipient" WHERE status = 'SENT') AS "peopleReached",
      (SELECT count(*)::int FROM "EmailRecipient" WHERE status = 'FAILED') AS "failedAddresses",
      (SELECT count(DISTINCT "emailId")::int FROM "EmailRecipient" WHERE status = 'FAILED') AS "postingsWithFailures",
      (SELECT count(*)::int FROM "RemovedEmail") AS "bouncedAddresses"`);
  return row!;
}

/** Needs attention: postings nobody received (newest first) and inactive users. */
export async function needsAttention() {
  const [failedPostings, inactiveUsers, inactiveTotal] = await Promise.all([
    listPostings({ status: "failed", sort: "createdAt", order: "desc", page: 1, pageSize: 5 }),
    db.user.findMany({
      where: { role: "USER", isActive: false },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, name: true, email: true, updatedAt: true },
    }),
    db.user.count({ where: { role: "USER", isActive: false } }),
  ]);
  return {
    failedPostings: { total: failedPostings.total, items: failedPostings.items },
    inactiveUsers: { total: inactiveTotal, items: inactiveUsers },
  };
}
