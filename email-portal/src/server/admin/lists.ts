import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { notFound } from "../http/errors";
import type { Page } from "../http/list-query";
import { likePattern, limitOffset, orderBy, where } from "../queries/sql";
import { POSTING_SORTS, listPostings } from "../queries/postings";

/**
 * Admin › Mailing lists (PRD F8): every user's lists, deleted ones included and labelled Deleted. View only —
 * nothing here changes a list.
 */

export const ADMIN_LIST_SORTS = ["name", "owner", "addresses", "createdAt", "updatedAt", "status"] as const;

export interface AdminListRow {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  addressCount: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export async function listAllLists(q: {
  userId?: string;
  q?: string;
  sort: (typeof ADMIN_LIST_SORTS)[number];
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<Page<AdminListRow>> {
  const conds: Prisma.Sql[] = [];
  if (q.userId) conds.push(Prisma.sql`ml."userId" = ${q.userId}::uuid`);
  if (q.q) conds.push(Prisma.sql`(ml."categoryName" ILIKE ${likePattern(q.q)} OR u.name ILIKE ${likePattern(q.q)})`);
  const order: Record<(typeof ADMIN_LIST_SORTS)[number], string> = {
    name: `lower(name)`,
    owner: `lower("ownerName")`,
    addresses: `"addressCount"`,
    createdAt: `"createdAt"`,
    updatedAt: `"updatedAt"`,
    status: `("deletedAt" IS NOT NULL)`,
  };
  const base = Prisma.sql`FROM "MailingList" ml JOIN "User" u ON u.id = ml."userId" ${where(conds)}`;
  const [items, total] = await Promise.all([
    db.$queryRaw<AdminListRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT ml.id, ml."categoryName" AS name, u.id AS "ownerId", u.name AS "ownerName",
          ml."createdAt", ml."updatedAt", ml."deletedAt",
          (SELECT count(*)::int FROM "MailingListEmail" a WHERE a."mailingListId" = ml.id AND a."deletedAt" IS NULL) AS "addressCount"
        ${base}
      ) x ${orderBy(order, q.sort, q.order, "id")} ${limitOffset(q)}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n ${base}`),
  ]);
  return { items, total: total[0]?.n ?? 0, page: q.page, pageSize: q.pageSize };
}

/** One list for the view-only popup: owner, Deleted note (who and when), counts. */
export async function adminListDetail(id: string) {
  const list = await db.mailingList.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true, email: true } }, deletedBy: { select: { name: true } } },
  });
  if (!list) throw notFound("That mailing list");
  const [addressCount, bouncedCount, removedCount] = await Promise.all([
    db.mailingListEmail.count({ where: { mailingListId: id, deletedAt: null } }),
    db.mailingListEmail.count({ where: { mailingListId: id, deletedAt: null, bouncedAt: { not: null } } }),
    db.mailingListEmail.count({ where: { mailingListId: id, deletedAt: { not: null } } }),
  ]);
  return {
    id: list.id,
    name: list.categoryName,
    owner: list.user,
    createdAt: list.createdAt,
    updatedAt: list.updatedAt,
    deletedAt: list.deletedAt,
    deletedBy: list.deletedBy?.name ?? null,
    addressCount,
    bouncedCount,
    removedCount,
  };
}

export const LIST_ADDRESS_SORTS = ["email", "name", "addedAt", "status", "removedAt"] as const;

/** Addresses in the list (live), or the ones the owner removed (removed = true), with dates. */
export async function adminListAddresses(
  id: string,
  removed: boolean,
  q: { sort: (typeof LIST_ADDRESS_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
) {
  await adminListDetail(id);
  const filter: Prisma.MailingListEmailWhereInput = {
    mailingListId: id,
    deletedAt: removed ? { not: null } : null,
    ...(q.q
      ? { OR: [{ email: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] }
      : {}),
  };
  const orderMap: Record<(typeof LIST_ADDRESS_SORTS)[number], Prisma.MailingListEmailOrderByWithRelationInput> = {
    email: { email: q.order },
    name: { name: { sort: q.order, nulls: "last" } },
    addedAt: { createdAt: q.order },
    status: { bouncedAt: { sort: q.order, nulls: "first" } },
    removedAt: { deletedAt: { sort: q.order, nulls: "last" } },
  };
  const [rows, total] = await Promise.all([
    db.mailingListEmail.findMany({
      where: filter,
      orderBy: [orderMap[q.sort], { id: q.order }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: {
        id: true,
        email: true,
        name: true,
        bouncedAt: true,
        bounceReason: true,
        createdAt: true,
        deletedAt: true,
      },
    }),
    db.mailingListEmail.count({ where: filter }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      bouncedAt: r.bouncedAt,
      bounceReason: r.bounceReason,
      addedAt: r.createdAt,
      removedAt: r.deletedAt,
    })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}

/** Emails sent to this list (postings that included it). */
export async function adminListEmails(
  id: string,
  q: { sort: (typeof POSTING_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
) {
  await adminListDetail(id);
  return listPostings({ ...q, status: "all", mailingListId: id });
}
