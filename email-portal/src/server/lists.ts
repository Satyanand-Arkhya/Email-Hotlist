import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { parseCsv, parseTyped, planAddresses } from "@/lib/address-parser";
import { db } from "./db";
import { logActivity } from "./activity";
import { ApiError, notFound } from "./http/errors";
import type { Page } from "./http/list-query";
import { likePattern, limitOffset, orderBy, where } from "./queries/sql";

/**
 * A User's mailing lists (PRD F11–F13). Only the owner can see or change their lists here; anyone else gets
 * "not found". Deleting a list or removing an address is a soft delete (kept on record, still shown to the Admin).
 */

const LIST_NOT_FOUND = "That mailing list";
const nameTaken = () =>
  new ApiError("conflict", "You already have a mailing list with this name.", {
    categoryName: "You already have a mailing list with this name.",
  });

const isUniqueViolation = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** The owner's live list, or 404 (also for other people's lists and deleted lists). */
export async function ownList(userId: string, listId: string) {
  const list = await db.mailingList.findFirst({ where: { id: listId, userId, deletedAt: null } });
  if (!list) throw notFound(LIST_NOT_FOUND);
  return list;
}

export const MY_LIST_SORTS = ["name", "addresses", "createdAt", "updatedAt"] as const;

export interface MyListRow {
  id: string;
  name: string;
  addressCount: number;
  bouncedCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export async function myLists(
  userId: string,
  q: { sort: (typeof MY_LIST_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
): Promise<Page<MyListRow>> {
  const conds = [Prisma.sql`ml."userId" = ${userId}::uuid`, Prisma.sql`ml."deletedAt" IS NULL`];
  if (q.q) conds.push(Prisma.sql`ml."categoryName" ILIKE ${likePattern(q.q)}`);
  const order: Record<(typeof MY_LIST_SORTS)[number], string> = {
    name: `lower(name)`,
    addresses: `"addressCount"`,
    createdAt: `"createdAt"`,
    updatedAt: `"updatedAt"`,
  };
  const [items, total] = await Promise.all([
    db.$queryRaw<MyListRow[]>(Prisma.sql`
      SELECT * FROM (
        SELECT ml.id, ml."categoryName" AS name, ml."createdAt", ml."updatedAt",
          (SELECT count(*)::int FROM "MailingListEmail" a WHERE a."mailingListId" = ml.id AND a."deletedAt" IS NULL) AS "addressCount",
          (SELECT count(*)::int FROM "MailingListEmail" a WHERE a."mailingListId" = ml.id AND a."deletedAt" IS NULL AND a."bouncedAt" IS NOT NULL) AS "bouncedCount"
        FROM "MailingList" ml ${where(conds)}
      ) x ${orderBy(order, q.sort, q.order, "id")} ${limitOffset(q)}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n FROM "MailingList" ml ${where(conds)}`),
  ]);
  return { items, total: total[0]?.n ?? 0, page: q.page, pageSize: q.pageSize };
}

/** All of the user's live lists with address counts, for the Posting page's list picker. */
export async function listsForPicker(userId: string) {
  return db.$queryRaw<{ id: string; name: string; addressCount: number }[]>(Prisma.sql`
    SELECT ml.id, ml."categoryName" AS name,
      (SELECT count(*)::int FROM "MailingListEmail" a WHERE a."mailingListId" = ml.id AND a."deletedAt" IS NULL) AS "addressCount"
    FROM "MailingList" ml WHERE ml."userId" = ${userId}::uuid AND ml."deletedAt" IS NULL
    ORDER BY lower(ml."categoryName"), ml.id`);
}

export async function listSummary(userId: string, listId: string) {
  const list = await ownList(userId, listId);
  const [addressCount, bouncedCount] = await Promise.all([
    db.mailingListEmail.count({ where: { mailingListId: listId, deletedAt: null } }),
    db.mailingListEmail.count({ where: { mailingListId: listId, deletedAt: null, bouncedAt: { not: null } } }),
  ]);
  return {
    id: list.id,
    name: list.categoryName,
    createdAt: list.createdAt,
    updatedAt: list.updatedAt,
    addressCount,
    bouncedCount,
  };
}

export async function createList(userId: string, categoryName: string) {
  try {
    return await db.$transaction(async (tx) => {
      const list = await tx.mailingList.create({ data: { userId, categoryName } });
      await logActivity(
        {
          actorId: userId,
          subjectUserId: userId,
          action: "LIST_CREATED",
          details: `created mailing list "${categoryName}"`,
          entityType: "MailingList",
          entityId: list.id,
        },
        tx,
      );
      return {
        id: list.id,
        name: list.categoryName,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
        addressCount: 0,
        bouncedCount: 0,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken();
    throw err;
  }
}

export async function renameList(userId: string, listId: string, categoryName: string) {
  const list = await ownList(userId, listId);
  if (list.categoryName === categoryName) return listSummary(userId, listId);
  try {
    await db.$transaction(async (tx) => {
      await tx.mailingList.update({ where: { id: listId }, data: { categoryName } });
      await logActivity(
        {
          actorId: userId,
          subjectUserId: userId,
          action: "LIST_RENAMED",
          details: `renamed mailing list "${list.categoryName}" to "${categoryName}"`,
          entityType: "MailingList",
          entityId: listId,
        },
        tx,
      );
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken();
    throw err;
  }
  return listSummary(userId, listId);
}

/** Soft delete: hidden from the owner, can't be sent to, kept on record with who and when (PRD F13, §5.4). */
export async function deleteList(userId: string, listId: string) {
  const list = await ownList(userId, listId);
  await db.$transaction(async (tx) => {
    const done = await tx.mailingList.updateMany({
      where: { id: listId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: userId },
    });
    if (done.count === 0) throw notFound(LIST_NOT_FOUND);
    await logActivity(
      {
        actorId: userId,
        subjectUserId: userId,
        action: "LIST_DELETED",
        details: `deleted mailing list "${list.categoryName}"`,
        entityType: "MailingList",
        entityId: listId,
      },
      tx,
    );
  });
}

export const ADDRESS_SORTS = ["email", "name", "addedAt", "status"] as const;

export async function listAddresses(
  userId: string,
  listId: string,
  q: { sort: (typeof ADDRESS_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
) {
  await ownList(userId, listId);
  const filter: Prisma.MailingListEmailWhereInput = {
    mailingListId: listId,
    deletedAt: null,
    ...(q.q
      ? { OR: [{ email: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] }
      : {}),
  };
  const orderMap: Record<(typeof ADDRESS_SORTS)[number], Prisma.MailingListEmailOrderByWithRelationInput> = {
    email: { email: q.order },
    name: { name: { sort: q.order, nulls: "last" } },
    addedAt: { createdAt: q.order },
    status: { bouncedAt: { sort: q.order, nulls: "first" } },
  };
  const [rows, total] = await Promise.all([
    db.mailingListEmail.findMany({
      where: filter,
      orderBy: [orderMap[q.sort], { id: q.order }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { id: true, email: true, name: true, bouncedAt: true, bounceReason: true, createdAt: true },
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
    })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}

/** How many problems to send back in full (counts are always complete). */
const REPORT_LIMIT = 500;
const INSERT_BATCH = 5000;

export interface AddResult {
  added: number;
  invalidCount: number;
  repeatedCount: number;
  invalid: string[];
  repeated: string[];
  tidied: string[];
}

/**
 * Adds addresses typed / pasted or from a file (PRD F12, §5.2). Valid new addresses are saved in the standard
 * form; unreadable ones are listed back; repeats (in the input or already in the list) are skipped and listed.
 * Inserts are batched; if someone else adds the same address at the same moment, the database keeps one.
 */
export async function addAddresses(
  userId: string,
  listId: string,
  input: { format: "text" | "csv"; content: string; fileName?: string },
): Promise<AddResult> {
  const list = await ownList(userId, listId);
  const entries = input.format === "csv" ? parseCsv(input.content) : parseTyped(input.content);
  const firstPlan = planAddresses(entries);

  // Which of the candidates are already in the list (live rows only)?
  const existing = new Set<string>();
  const candidates = firstPlan.toAdd.map((a) => a.email);
  for (let i = 0; i < candidates.length; i += INSERT_BATCH) {
    const found = await db.mailingListEmail.findMany({
      where: { mailingListId: listId, deletedAt: null, email: { in: candidates.slice(i, i + INSERT_BATCH) } },
      select: { email: true },
    });
    for (const f of found) existing.add(f.email);
  }
  const plan = planAddresses(entries, existing);

  let added = 0;
  for (let i = 0; i < plan.toAdd.length; i += INSERT_BATCH) {
    const batch = plan.toAdd.slice(i, i + INSERT_BATCH);
    const res = await db.mailingListEmail.createMany({
      data: batch.map((a) => ({ mailingListId: listId, email: a.email, name: a.name || null })),
      skipDuplicates: true, // ON CONFLICT DO NOTHING: a concurrent add of the same address keeps one row
    });
    added += res.count;
  }
  const lostToRace = plan.toAdd.length - added;
  const repeatedCount = plan.repeated.length + lostToRace;

  if (added > 0) {
    const skipped = plan.invalid.length + repeatedCount;
    const how =
      input.format === "csv"
        ? `from ${input.fileName ? `the file ${input.fileName}` : "a file"}`
        : "by typing or pasting";
    await db.$transaction(async (tx) => {
      await tx.mailingList.update({ where: { id: listId }, data: { updatedAt: new Date() } });
      await logActivity(
        {
          actorId: userId,
          subjectUserId: userId,
          action: "ADDRESSES_ADDED",
          details: `added ${added} ${added === 1 ? "address" : "addresses"} to "${list.categoryName}" ${how}${skipped ? ` (${skipped} skipped)` : ""}`,
          entityType: "MailingList",
          entityId: listId,
        },
        tx,
      );
    });
  }

  return {
    added,
    invalidCount: plan.invalid.length,
    repeatedCount,
    invalid: plan.invalid.slice(0, REPORT_LIMIT),
    repeated: plan.repeated.slice(0, REPORT_LIMIT),
    tidied: plan.tidied.slice(0, REPORT_LIMIT),
  };
}

/** Remove one address: soft delete, kept on record; the Admin sees it under "addresses the owner removed". */
export async function removeAddress(userId: string, listId: string, addressId: string) {
  const list = await ownList(userId, listId);
  const row = await db.mailingListEmail.findFirst({ where: { id: addressId, mailingListId: listId, deletedAt: null } });
  if (!row) throw notFound("That address");
  await db.$transaction(async (tx) => {
    const done = await tx.mailingListEmail.updateMany({
      where: { id: addressId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: userId },
    });
    if (done.count === 0) throw notFound("That address");
    await tx.mailingList.update({ where: { id: listId }, data: { updatedAt: new Date() } });
    await logActivity(
      {
        actorId: userId,
        subjectUserId: userId,
        action: "ADDRESS_REMOVED",
        details: `removed ${row.email} from "${list.categoryName}"`,
        entityType: "MailingList",
        entityId: listId,
      },
      tx,
    );
  });
}
