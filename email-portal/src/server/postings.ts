import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { logActivity } from "./activity";
import { ApiError, notFound } from "./http/errors";
import { cleanEmailHtml, emailText, isBlank } from "./html";
import { logger } from "./logger";
import { enqueueRecipients } from "./sending/queue";
import { env } from "./env";
import { parseAllowlist } from "@/lib/test-recipients";

/**
 * Posting (PRD F14, §5.3): one email to one, several or all of the user's mailing lists. Each address gets the email
 * once even if it is in several lists; bounced addresses are still included until the user removes them.
 * Sent from the portal's address with the user's name; replies go to the user (PRD §5.3).
 */

/**
 * Test mode (SEND_TEST_ALLOWLIST / SEND_TEST_MAX_RECIPIENTS): checked on the saved recipients inside the posting's
 * transaction, so a list changed at the same moment can't slip past; a refused posting leaves nothing behind.
 */
async function checkTestMode(tx: Prisma.TransactionClient, emailId: string, people: number) {
  const e = env();
  const fail = (message: string) => {
    throw new ApiError("validation_failed", "Some values are not valid.", { mailingLists: message });
  };
  if (e.SEND_TEST_MAX_RECIPIENTS && people > e.SEND_TEST_MAX_RECIPIENTS) {
    fail(
      `Test mode: a posting can go to at most ${e.SEND_TEST_MAX_RECIPIENTS} people; this one would go to ${people}.`,
    );
  }
  const allow = e.SEND_TEST_ALLOWLIST ? parseAllowlist(e.SEND_TEST_ALLOWLIST) : null;
  if (!allow) return;
  const rows = await tx.$queryRaw<{ n: number; sample: string[] | null }[]>(Prisma.sql`
    SELECT count(*)::int AS n, (array_agg("toAddress" ORDER BY "toAddress"))[1:3] AS sample
    FROM "EmailRecipient"
    WHERE "emailId" = ${emailId}::uuid
      AND NOT ("toAddress" = ANY(${[...allow.addresses]}::text[])
               OR split_part("toAddress", '@', 2) = ANY(${[...allow.domains]}::text[]))`);
  const n = rows[0]?.n ?? 0;
  if (n > 0) {
    fail(
      `Test mode: ${n} ${n === 1 ? "address isn't" : "addresses aren't"} on the test list (${(rows[0]?.sample ?? []).join(", ")}${n > 3 ? ", …" : ""}). Choose lists with only test addresses.`,
    );
  }
}

export type Target = { all: true } | { all: false; listIds: string[] };

/** The user's live lists for the target, or 404 if any chosen list isn't theirs / was deleted. */
async function targetLists(userId: string, target: Target) {
  if (target.all) {
    return db.mailingList.findMany({
      where: { userId, deletedAt: null },
      select: { id: true, categoryName: true },
      orderBy: { categoryName: "asc" },
    });
  }
  const ids = [...new Set(target.listIds)];
  const lists = await db.mailingList.findMany({
    where: { id: { in: ids }, userId, deletedAt: null },
    select: { id: true, categoryName: true },
    orderBy: { categoryName: "asc" },
  });
  if (lists.length !== ids.length) throw notFound("One of the chosen mailing lists");
  return lists;
}

const distinctAddresses = (listIds: string[]) => Prisma.sql`
  SELECT DISTINCT a.email FROM "MailingListEmail" a
  WHERE a."mailingListId" IN (${Prisma.join(listIds.map((id) => Prisma.sql`${id}::uuid`))}) AND a."deletedAt" IS NULL`;

/** "This will go to N people" on the Posting page (duplicates across lists counted once). */
export async function recipientCount(userId: string, target: Target): Promise<number> {
  const lists = await targetLists(userId, target);
  if (lists.length === 0) return 0;
  const [row] = await db.$queryRaw<{ n: number }[]>(
    Prisma.sql`SELECT count(*)::int AS n FROM (${distinctAddresses(lists.map((l) => l.id))}) d`,
  );
  return row?.n ?? 0;
}

export async function createPosting(userId: string, input: { subject: string; body: string; target: Target }) {
  const body = cleanEmailHtml(input.body);
  if (isBlank(body))
    throw new ApiError("validation_failed", "Some values are not valid.", { body: "Write a message." });
  const bodyText = emailText(body);
  const lists = await targetLists(userId, input.target);
  if (lists.length === 0) {
    throw new ApiError("validation_failed", "Some values are not valid.", {
      mailingLists: "You don't have any mailing lists yet.",
    });
  }
  const listIds = lists.map((l) => l.id);

  const posting = await db.$transaction(
    async (tx) => {
      const email = await tx.email.create({
        data: {
          userId,
          subject: input.subject,
          body,
          bodyText,
          sendToAll: input.target.all,
          recipientCount: 0,
          mailingLists: { createMany: { data: listIds.map((mailingListId) => ({ mailingListId })) } },
        },
        select: { id: true },
      });
      // One row per distinct address, in one statement (fast for very large lists).
      const inserted = await tx.$executeRaw(Prisma.sql`
        INSERT INTO "EmailRecipient" (id, "emailId", "toAddress", status, attempts, "createdAt", "updatedAt")
        SELECT gen_random_uuid(), ${email.id}::uuid, d.email, 'PENDING', 0, now(), now() FROM (${distinctAddresses(listIds)}) d`);
      if (inserted === 0) {
        throw new ApiError("validation_failed", "Some values are not valid.", {
          mailingLists: "No one to send to: the chosen mailing lists have no addresses.",
        });
      }
      await checkTestMode(tx, email.id, inserted);
      await tx.email.update({ where: { id: email.id }, data: { recipientCount: inserted } });
      const names = input.target.all ? "all mailing lists" : lists.map((l) => `"${l.categoryName}"`).join(", ");
      await logActivity(
        {
          actorId: userId,
          subjectUserId: userId,
          action: "EMAIL_SENT",
          details: `sent "${input.subject}" to ${names} (${inserted} ${inserted === 1 ? "person" : "people"})`,
          entityType: "Email",
          entityId: email.id,
        },
        tx,
      );
      return { id: email.id, recipientCount: inserted };
    },
    { timeout: 60_000 },
  );

  // Queue after the posting is saved. If queuing fails, the worker's safety net picks the recipients up later.
  try {
    for (let cursor: string | undefined; ;) {
      const batch = await db.emailRecipient.findMany({
        where: { emailId: posting.id },
        select: { id: true },
        orderBy: { id: "asc" },
        take: 5000,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (batch.length === 0) break;
      await enqueueRecipients(batch.map((b) => b.id));
      cursor = batch[batch.length - 1]!.id;
    }
  } catch (err) {
    logger().error({ err, emailId: posting.id }, "queuing failed; the safety net will retry");
  }
  return posting;
}
