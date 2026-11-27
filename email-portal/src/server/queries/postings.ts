import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { postingStatus, type PostingStatus, type RecipientCounts } from "@/lib/posting-status";
import { db } from "../db";
import { logActivity } from "../activity";
import { notFound } from "../http/errors";
import type { Page } from "../http/list-query";
import { likePattern, limitOffset, orderBy, where } from "./sql";

/**
 * Postings, failed addresses and bounced addresses — one set of queries for every screen (user Status,
 * Admin Status, the Admin's user popup, dashboard), so the numbers always agree (PRD §5.3).
 */

export interface ListRef {
  id: string;
  name: string;
  deleted: boolean;
}

export interface PostingRow {
  id: string;
  subject: string;
  createdAt: Date;
  sendToAll: boolean;
  recipientCount: number;
  userId: string;
  userName: string;
  counts: RecipientCounts;
  status: PostingStatus;
  lists: ListRef[];
}

export const POSTING_SORTS = ["createdAt", "subject", "user", "status"] as const;
export type PostingSort = (typeof POSTING_SORTS)[number];

const POSTING_ORDER: Record<PostingSort, string> = {
  createdAt: `e."createdAt"`,
  subject: `lower(e.subject)`,
  user: `lower(u.name)`,
  // sending (0) < sent (1) < failed (2)
  status: `CASE WHEN c.pending > 0 THEN 0 WHEN c.sent > 0 THEN 1 ELSE 2 END`,
};

/**
 * status: "all" every posting · "sent" reached at least one person or still sending · "failed" nobody got it.
 */
export async function listPostings(opts: {
  userId?: string;
  /** Only postings that went to this mailing list. */
  mailingListId?: string;
  status: "all" | "sent" | "failed";
  q?: string;
  sort: PostingSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<Page<PostingRow>> {
  const conds: Prisma.Sql[] = [];
  if (opts.userId) conds.push(Prisma.sql`e."userId" = ${opts.userId}::uuid`);
  if (opts.mailingListId) {
    conds.push(
      Prisma.sql`EXISTS (SELECT 1 FROM "EmailMailingList" eml WHERE eml."emailId" = e.id AND eml."mailingListId" = ${opts.mailingListId}::uuid)`,
    );
  }
  if (opts.q) conds.push(Prisma.sql`e.subject ILIKE ${likePattern(opts.q)}`);
  if (opts.status === "sent") conds.push(Prisma.sql`(c.pending > 0 OR c.sent > 0)`);
  if (opts.status === "failed") conds.push(Prisma.sql`(c.pending = 0 AND c.sent = 0)`);

  const base = Prisma.sql`
    FROM "Email" e
    JOIN "User" u ON u.id = e."userId"
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE r.status = 'PENDING')::int AS pending,
             count(*) FILTER (WHERE r.status = 'SENT')::int    AS sent,
             count(*) FILTER (WHERE r.status = 'FAILED')::int  AS failed,
             count(*) FILTER (WHERE r.status = 'BOUNCED')::int AS bounced
      FROM "EmailRecipient" r WHERE r."emailId" = e.id
    ) c
    ${where(conds)}`;

  const [rows, total] = await Promise.all([
    db.$queryRaw<
      (Omit<PostingRow, "counts" | "status" | "lists"> & RecipientCounts)[]
    >(Prisma.sql`SELECT e.id, e.subject, e."createdAt", e."sendToAll", e."recipientCount",
                        u.id AS "userId", u.name AS "userName", c.pending, c.sent, c.failed, c.bounced
                 ${base} ${orderBy(POSTING_ORDER, opts.sort, opts.order, "e.id")} ${limitOffset(opts)}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${base}`),
  ]);

  const lists = await listsOfPostings(rows.map((r) => r.id));
  return {
    items: rows.map(({ pending, sent, failed, bounced, ...r }) => {
      const counts = { pending, sent, failed, bounced };
      return { ...r, counts, status: postingStatus(counts), lists: lists.get(r.id) ?? [] };
    }),
    total: total[0]?.n ?? 0,
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

async function listsOfPostings(emailIds: string[]): Promise<Map<string, ListRef[]>> {
  const out = new Map<string, ListRef[]>();
  if (emailIds.length === 0) return out;
  const links = await db.emailMailingList.findMany({
    where: { emailId: { in: emailIds } },
    select: { emailId: true, mailingList: { select: { id: true, categoryName: true, deletedAt: true } } },
  });
  for (const l of links) {
    const arr = out.get(l.emailId) ?? [];
    arr.push({ id: l.mailingList.id, name: l.mailingList.categoryName, deleted: l.mailingList.deletedAt !== null });
    out.set(l.emailId, arr);
  }
  for (const arr of out.values()) arr.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export interface AddressRow {
  id: string;
  email: string;
  reason: string;
  date: Date;
  emailId: string;
  subject: string;
  userId: string;
  userName: string;
  lists: ListRef[];
}

export const ADDRESS_SORTS = ["date", "email", "subject", "user", "reason"] as const;
export type AddressSort = (typeof ADDRESS_SORTS)[number];

/**
 * Failed tab (PRD §5.3): one row per address a posting could not be delivered to. Rows the owner deleted are
 * erased from the database, so they appear nowhere.
 */
export async function listFailedAddresses(opts: {
  userId?: string;
  q?: string;
  sort: AddressSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<Page<AddressRow>> {
  const conds: Prisma.Sql[] = [Prisma.sql`r.status = 'FAILED'`];
  if (opts.userId) conds.push(Prisma.sql`e."userId" = ${opts.userId}::uuid`);
  if (opts.q)
    conds.push(Prisma.sql`(r."toAddress" ILIKE ${likePattern(opts.q)} OR e.subject ILIKE ${likePattern(opts.q)})`);
  const order: Record<AddressSort, string> = {
    date: `r."updatedAt"`,
    email: `r."toAddress"`,
    subject: `lower(e.subject)`,
    user: `lower(u.name)`,
    reason: `lower(coalesce(r.error, ''))`,
  };
  const base = Prisma.sql`FROM "EmailRecipient" r JOIN "Email" e ON e.id = r."emailId" JOIN "User" u ON u.id = e."userId" ${where(conds)}`;
  const [rows, total] = await Promise.all([
    db.$queryRaw<(Omit<AddressRow, "lists" | "reason"> & { reason: string | null })[]>(
      Prisma.sql`SELECT r.id, r."toAddress" AS email, r.error AS reason, r."updatedAt" AS date, e.id AS "emailId",
                        e.subject, u.id AS "userId", u.name AS "userName"
                 ${base} ${orderBy(order, opts.sort, opts.order, "r.id")} ${limitOffset(opts)}`,
    ),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${base}`),
  ]);
  const lists = await listsHoldingAddress(rows.map((r) => ({ emailId: r.emailId, email: r.email })));
  return {
    items: rows.map((r) => ({
      ...r,
      reason: r.reason ?? "Delivery failed.",
      lists: lists.get(`${r.emailId}|${r.email}`) ?? [],
    })),
    total: total[0]?.n ?? 0,
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

/** For each (posting, address): the posting's mailing lists that contain that address. */
async function listsHoldingAddress(pairs: { emailId: string; email: string }[]): Promise<Map<string, ListRef[]>> {
  const out = new Map<string, ListRef[]>();
  if (pairs.length === 0) return out;
  const postingLists = await listsOfPostings([...new Set(pairs.map((p) => p.emailId))]);
  const listIds = [...new Set([...postingLists.values()].flat().map((l) => l.id))];
  const holders = await db.mailingListEmail.findMany({
    where: { mailingListId: { in: listIds }, email: { in: [...new Set(pairs.map((p) => p.email))] } },
    select: { mailingListId: true, email: true },
  });
  const has = new Set(holders.map((h) => `${h.mailingListId}|${h.email}`));
  for (const p of pairs) {
    out.set(
      `${p.emailId}|${p.email}`,
      (postingLists.get(p.emailId) ?? []).filter((l) => has.has(`${l.id}|${p.email}`)),
    );
  }
  return out;
}

export interface BouncedRow {
  id: string;
  email: string;
  reason: "BOUNCED" | "NOT_FOUND";
  date: Date;
  emailId: string;
  subject: string;
  userId: string;
  userName: string;
  list: ListRef;
}

/** Bounced tab (PRD §5.3): one row per address per posting per list it bounced on. */
export async function listBouncedAddresses(opts: {
  userId?: string;
  q?: string;
  sort: AddressSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<Page<BouncedRow>> {
  const conds: Prisma.Sql[] = [];
  if (opts.userId) conds.push(Prisma.sql`x."userId" = ${opts.userId}::uuid`);
  if (opts.q) conds.push(Prisma.sql`(x.email ILIKE ${likePattern(opts.q)} OR e.subject ILIKE ${likePattern(opts.q)})`);
  const order: Record<AddressSort, string> = {
    date: `x."removedAt"`,
    email: `x.email`,
    subject: `lower(e.subject)`,
    user: `lower(u.name)`,
    reason: `x.reason`,
  };
  const base = Prisma.sql`FROM "RemovedEmail" x JOIN "Email" e ON e.id = x."emailId" JOIN "User" u ON u.id = x."userId"
                          JOIN "MailingList" ml ON ml.id = x."mailingListId" ${where(conds)}`;
  const [rows, total] = await Promise.all([
    db.$queryRaw<
      (Omit<BouncedRow, "list"> & { listId: string; listName: string; listDeleted: boolean })[]
    >(Prisma.sql`SELECT x.id, x.email, x.reason::text AS reason, x."removedAt" AS date, e.id AS "emailId", e.subject,
                        u.id AS "userId", u.name AS "userName", ml.id AS "listId", ml."categoryName" AS "listName",
                        (ml."deletedAt" IS NOT NULL) AS "listDeleted"
                 ${base} ${orderBy(order, opts.sort, opts.order, "x.id")} ${limitOffset(opts)}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${base}`),
  ]);
  return {
    items: rows.map(({ listId, listName, listDeleted, ...r }) => ({
      ...r,
      list: { id: listId, name: listName, deleted: listDeleted },
    })),
    total: total[0]?.n ?? 0,
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

/** Totals for one user, counted exactly like the lists above. */
export async function userTotals(userId: string) {
  const [row] = await db.$queryRaw<
    { postingsSent: number; peopleReached: number; failed: number; bounced: number; mailingLists: number }[]
  >(Prisma.sql`
    SELECT
      (SELECT count(*)::int FROM "Email" e WHERE e."userId" = ${userId}::uuid AND EXISTS (
         SELECT 1 FROM "EmailRecipient" r WHERE r."emailId" = e.id AND r.status IN ('SENT','PENDING'))) AS "postingsSent",
      (SELECT count(*)::int FROM "EmailRecipient" r JOIN "Email" e ON e.id = r."emailId"
         WHERE e."userId" = ${userId}::uuid AND r.status = 'SENT') AS "peopleReached",
      (SELECT count(*)::int FROM "EmailRecipient" r JOIN "Email" e ON e.id = r."emailId"
         WHERE e."userId" = ${userId}::uuid AND r.status = 'FAILED') AS failed,
      (SELECT count(*)::int FROM "RemovedEmail" x WHERE x."userId" = ${userId}::uuid) AS bounced,
      (SELECT count(*)::int FROM "MailingList" ml WHERE ml."userId" = ${userId}::uuid AND ml."deletedAt" IS NULL) AS "mailingLists"
  `);
  return row!;
}

export interface PostingDetail {
  id: string;
  subject: string;
  body: string;
  createdAt: Date;
  sendToAll: boolean;
  recipientCount: number;
  user: { id: string; name: string; email: string };
  counts: RecipientCounts;
  status: PostingStatus;
  lists: ListRef[];
}

/** One posting with its counts (PRD F15 popup). `ownerId` limits it to that user's own postings (404 otherwise). */
export async function postingDetail(id: string, ownerId?: string): Promise<PostingDetail> {
  const email = await db.email.findFirst({
    where: { id, ...(ownerId ? { userId: ownerId } : {}) },
    select: {
      id: true,
      subject: true,
      body: true,
      createdAt: true,
      sendToAll: true,
      recipientCount: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
  if (!email) throw notFound("That email");
  const grouped = await db.emailRecipient.groupBy({ by: ["status"], where: { emailId: id }, _count: true });
  const counts: RecipientCounts = { pending: 0, sent: 0, failed: 0, bounced: 0 };
  for (const g of grouped) counts[g.status.toLowerCase() as keyof RecipientCounts] = g._count;
  const lists = (await listsOfPostings([id])).get(id) ?? [];
  return { ...email, counts, status: postingStatus(counts), lists };
}

export const RECIPIENT_SORTS = ["email", "status", "sentAt"] as const;

/** The people a posting went to, one page at a time, optionally only one status (the counts filter the list). */
export async function postingRecipients(
  id: string,
  q: {
    status?: "PENDING" | "SENT" | "FAILED" | "BOUNCED";
    q?: string;
    sort: (typeof RECIPIENT_SORTS)[number];
    order: "asc" | "desc";
    page: number;
    pageSize: number;
  },
) {
  const filter: Prisma.EmailRecipientWhereInput = {
    emailId: id,
    ...(q.status ? { status: q.status } : {}),
    ...(q.q ? { toAddress: { contains: q.q, mode: "insensitive" } } : {}),
  };
  const orderMap: Record<(typeof RECIPIENT_SORTS)[number], Prisma.EmailRecipientOrderByWithRelationInput> = {
    email: { toAddress: q.order },
    status: { status: q.order },
    sentAt: { sentAt: { sort: q.order, nulls: "last" } },
  };
  const [rows, total] = await Promise.all([
    db.emailRecipient.findMany({
      where: filter,
      orderBy: [orderMap[q.sort], { id: q.order }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { id: true, toAddress: true, status: true, error: true, sentAt: true, updatedAt: true },
    }),
    db.emailRecipient.count({ where: filter }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      email: r.toAddress,
      status: r.status,
      error: r.error,
      sentAt: r.sentAt,
      updatedAt: r.updatedAt,
    })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}

/**
 * Delete failed addresses (PRD F15, §5.3): a permanent delete — the rows are erased for the user and the Admin.
 * Only the user's own FAILED rows; if any chosen id isn't one of them, nothing is deleted. A FAILED_DELETED entry
 * records who deleted which addresses and when. The posting keeps its recipientCount.
 */
export async function deleteFailed(userId: string, target: { ids: string[] } | { all: true }): Promise<number> {
  const mine: Prisma.EmailRecipientWhereInput = { status: "FAILED", email: { userId } };
  const where: Prisma.EmailRecipientWhereInput =
    "all" in target ? mine : { ...mine, id: { in: [...new Set(target.ids)] } };
  const wanted = "all" in target ? undefined : new Set(target.ids).size;

  return db.$transaction(async (tx) => {
    const rows = await tx.emailRecipient.findMany({
      where,
      select: { id: true, toAddress: true, email: { select: { subject: true } } },
      take: 100_000,
    });
    if (wanted !== undefined && rows.length !== wanted) throw notFound("Some of the chosen addresses");
    if (rows.length === 0) return 0;
    const res = await tx.emailRecipient.deleteMany({ where: { id: { in: rows.map((r) => r.id) }, status: "FAILED" } });
    if (res.count !== rows.length) throw notFound("Some of the chosen addresses"); // someone else deleted them first
    const sample = rows.slice(0, 20).map((r) => `${r.toAddress} ("${r.email.subject}")`);
    const more = rows.length > sample.length ? ` and ${rows.length - sample.length} more` : "";
    await logActivity(
      {
        actorId: userId,
        subjectUserId: userId,
        action: "FAILED_DELETED",
        details: `deleted ${rows.length} failed ${rows.length === 1 ? "address" : "addresses"}: ${sample.join(", ")}${more}`,
      },
      tx,
    );
    return res.count;
  });
}
