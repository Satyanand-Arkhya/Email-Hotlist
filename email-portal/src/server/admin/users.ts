import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { env } from "../env";
import { logActivity } from "../activity";
import { generatePassword, hashPassword } from "../auth/password";
import { endAllSessions } from "../auth/session";
import { emailSender } from "../email/sender";
import { loginDetailsEmail } from "../email/templates";
import { ApiError, notFound } from "../http/errors";
import type { Page } from "../http/list-query";
import { logger } from "../logger";
import { likePattern, limitOffset, orderBy, where } from "../queries/sql";
import { userTotals } from "../queries/postings";

/** Admin › Users (PRD F3–F6). The Admin manages Users; Admin accounts aren't listed or editable here. */

export interface UserRow {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  listCount: number;
  totalAddresses: number;
  /** Postings that reached at least one person or are still sending (same rule as Status, PRD §5.3). */
  sentCount: number;
  /** Failed addresses (one per row, as on the Failed tab). */
  failedCount: number;
  lastActiveAt: Date | null;
  createdAt: Date;
}

export const USER_SORTS = [
  "name",
  "email",
  "status",
  "lists",
  "totalEmails",
  "sent",
  "failed",
  "lastActive",
  "createdAt",
] as const;
export type UserSort = (typeof USER_SORTS)[number];

const USER_ORDER: Record<UserSort, string> = {
  name: `lower(u.name)`,
  email: `u.email`,
  status: `u."isActive"`,
  lists: `"listCount"`,
  totalEmails: `"totalAddresses"`,
  sent: `"sentCount"`,
  failed: `"failedCount"`,
  lastActive: `"lastActiveAt"`,
  createdAt: `u."createdAt"`,
};

/** Live lists, live addresses in live lists, and the latest thing the person did (activity log). */
const USER_COLUMNS = Prisma.sql`
  u.id, u.name, u.email, u."isActive", u."createdAt",
  (SELECT count(*)::int FROM "MailingList" ml WHERE ml."userId" = u.id AND ml."deletedAt" IS NULL) AS "listCount",
  (SELECT count(*)::int FROM "MailingListEmail" a JOIN "MailingList" ml ON ml.id = a."mailingListId"
     WHERE ml."userId" = u.id AND ml."deletedAt" IS NULL AND a."deletedAt" IS NULL) AS "totalAddresses",
  (SELECT count(*)::int FROM "Email" e WHERE e."userId" = u.id AND EXISTS (
     SELECT 1 FROM "EmailRecipient" r WHERE r."emailId" = e.id AND r.status IN ('SENT','PENDING'))) AS "sentCount",
  (SELECT count(*)::int FROM "EmailRecipient" r JOIN "Email" e ON e.id = r."emailId"
     WHERE e."userId" = u.id AND r.status = 'FAILED') AS "failedCount",
  (SELECT max(l."createdAt") FROM "ActivityLog" l WHERE l."actorId" = u.id) AS "lastActiveAt"`;

export async function listUsers(q: {
  q?: string;
  sort: UserSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<Page<UserRow>> {
  const conds = [Prisma.sql`u.role = 'USER'`];
  if (q.q) conds.push(Prisma.sql`(u.name ILIKE ${likePattern(q.q)} OR u.email ILIKE ${likePattern(q.q)})`);
  const [items, total] = await Promise.all([
    db.$queryRaw<UserRow[]>(
      Prisma.sql`SELECT * FROM (SELECT ${USER_COLUMNS} FROM "User" u ${where(conds)}) u
                 ${orderBy(USER_ORDER, q.sort, q.order, "u.id")} ${limitOffset(q)}`,
    ),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n FROM "User" u ${where(conds)}`),
  ]);
  return { items, total: total[0]?.n ?? 0, page: q.page, pageSize: q.pageSize };
}

/** A User (never an Admin) or 404. */
async function findManagedUser(id: string) {
  const user = await db.user.findUnique({ where: { id } });
  if (!user || user.role !== "USER") throw notFound("That user");
  return user;
}

export async function userDetails(id: string) {
  const user = await findManagedUser(id);
  const [totals, last] = await Promise.all([
    userTotals(id),
    db.activityLog.findFirst({ where: { actorId: id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isActive: user.isActive,
    createdAt: user.createdAt,
    lastActiveAt: last?.createdAt ?? null,
    totals,
  };
}

const emailTaken = () =>
  new ApiError("conflict", "This email already has an account.", { email: "This email already has an account." });

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/**
 * Add user (PRD F3, §5.1): name and email only. Created Active with a random password, and the login details are
 * emailed at once. Both happen together: if the email can't be sent, nothing is saved.
 */
export async function addUser(adminId: string, input: { name: string; email: string }) {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  try {
    return await db.$transaction(
      async (tx) => {
        const user = await tx.user.create({
          data: { name: input.name, email: input.email, passwordHash, role: "USER", isActive: true },
          select: { id: true, name: true, email: true, isActive: true },
        });
        await logActivity(
          {
            actorId: adminId,
            subjectUserId: user.id,
            action: "USER_ADDED",
            details: `added user ${user.name} (${user.email})`,
            entityType: "User",
            entityId: user.id,
          },
          tx,
        );
        // Sent inside the transaction: if this throws, the user is not created.
        await emailSender().send(loginDetailsEmail(user.email, user.name, password, env().APP_URL));
        await logActivity(
          {
            actorId: adminId,
            subjectUserId: user.id,
            action: "LOGIN_SENT",
            details: `emailed login details to ${user.email}`,
            entityType: "User",
            entityId: user.id,
          },
          tx,
        );
        return user;
      },
      { timeout: 30_000 },
    );
  } catch (err) {
    if (isUniqueViolation(err)) throw emailTaken();
    if (err instanceof ApiError) throw err;
    logger().error({ err }, "add user failed");
    throw new ApiError("internal", "Couldn't send the login details, so the user was not added. Try again.");
  }
}

/** Edit name / email, or make Active / Inactive (PRD F4). Inactive ends the person's sessions at once. */
export async function updateUser(
  adminId: string,
  id: string,
  input: { name?: string; email?: string; isActive?: boolean },
) {
  const before = await findManagedUser(id);
  const changes: string[] = [];
  if (input.name !== undefined && input.name !== before.name) changes.push(`name "${before.name}" → "${input.name}"`);
  if (input.email !== undefined && input.email !== before.email) changes.push(`email ${before.email} → ${input.email}`);
  const statusChanged = input.isActive !== undefined && input.isActive !== before.isActive;
  if (changes.length === 0 && !statusChanged) return userDetails(id);

  try {
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { name: input.name, email: input.email, isActive: input.isActive },
      });
      if (changes.length) {
        await logActivity(
          {
            actorId: adminId,
            subjectUserId: id,
            action: "USER_UPDATED",
            details: `edited user: ${changes.join("; ")}`,
            entityType: "User",
            entityId: id,
          },
          tx,
        );
      }
      if (statusChanged) {
        const name = input.name ?? before.name;
        await logActivity(
          {
            actorId: adminId,
            subjectUserId: id,
            action: "USER_STATUS",
            details: `made ${name} ${input.isActive ? "Active" : "Inactive"}`,
            entityType: "User",
            entityId: id,
          },
          tx,
        );
      }
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw emailTaken();
    throw err;
  }
  if (input.isActive === false) await endAllSessions(id);
  return userDetails(id);
}

export const USER_LIST_SORTS = ["name", "addresses", "createdAt", "updatedAt", "status"] as const;

/** Mailing lists tab: every list of the user, deleted ones included (marked Deleted). */
export async function userMailingLists(
  id: string,
  q: { sort: (typeof USER_LIST_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
) {
  await findManagedUser(id);
  const order: Record<(typeof USER_LIST_SORTS)[number], string> = {
    name: `lower(ml."categoryName")`,
    addresses: `"addressCount"`,
    createdAt: `ml."createdAt"`,
    updatedAt: `ml."updatedAt"`,
    status: `(ml."deletedAt" IS NOT NULL)`,
  };
  const conds = [Prisma.sql`ml."userId" = ${id}::uuid`];
  if (q.q) conds.push(Prisma.sql`ml."categoryName" ILIKE ${likePattern(q.q)}`);
  const [items, total] = await Promise.all([
    db.$queryRaw<
      { id: string; name: string; addressCount: number; createdAt: Date; updatedAt: Date; deletedAt: Date | null }[]
    >(Prisma.sql`SELECT * FROM (SELECT ml.id, ml."categoryName" AS name, ml."createdAt", ml."updatedAt", ml."deletedAt",
                   ml."userId", ml."categoryName",
                   (SELECT count(*)::int FROM "MailingListEmail" a WHERE a."mailingListId" = ml.id AND a."deletedAt" IS NULL) AS "addressCount"
                 FROM "MailingList" ml ${where(conds)}) ml
                 ${orderBy(order, q.sort, q.order, "ml.id")} ${limitOffset(q)}`),
    db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n FROM "MailingList" ml ${where(conds)}`),
  ]);
  return {
    items: items.map(({ id: lid, name, addressCount, createdAt, updatedAt, deletedAt }) => ({
      id: lid,
      name,
      addressCount,
      createdAt,
      updatedAt,
      deletedAt,
    })),
    total: total[0]?.n ?? 0,
    page: q.page,
    pageSize: q.pageSize,
  };
}

export const ADDRESS_LIST_SORTS = ["email", "name", "list", "addedAt"] as const;

/** "Total emails" popup: every live address across the user's live mailing lists, with its list. */
export async function userAddresses(
  id: string,
  q: { sort: (typeof ADDRESS_LIST_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number; q?: string },
) {
  await findManagedUser(id);
  const where: Prisma.MailingListEmailWhereInput = {
    deletedAt: null,
    mailingList: { userId: id, deletedAt: null },
    ...(q.q
      ? { OR: [{ email: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] }
      : {}),
  };
  const orderMap: Record<(typeof ADDRESS_LIST_SORTS)[number], Prisma.MailingListEmailOrderByWithRelationInput> = {
    email: { email: q.order },
    name: { name: { sort: q.order, nulls: "last" } },
    list: { mailingList: { categoryName: q.order } },
    addedAt: { createdAt: q.order },
  };
  const [rows, total] = await Promise.all([
    db.mailingListEmail.findMany({
      where,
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
        mailingList: { select: { id: true, categoryName: true } },
      },
    }),
    db.mailingListEmail.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      bounced: r.bouncedAt !== null,
      bounceReason: r.bounceReason,
      addedAt: r.createdAt,
      list: { id: r.mailingList.id, name: r.mailingList.categoryName },
    })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}

export const ACTIVITY_SORTS = ["createdAt", "action"] as const;

/** Activity tab (PRD F10): everything done by or to the user, newest first by default. Read-only. */
export async function userActivity(
  id: string,
  q: { sort: (typeof ACTIVITY_SORTS)[number]; order: "asc" | "desc"; page: number; pageSize: number },
) {
  await findManagedUser(id);
  const where: Prisma.ActivityLogWhereInput = { OR: [{ subjectUserId: id }, { actorId: id }] };
  const [rows, total] = await Promise.all([
    db.activityLog.findMany({
      where,
      orderBy: [q.sort === "action" ? { action: q.order } : { createdAt: q.order }, { id: q.order }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: {
        id: true,
        action: true,
        details: true,
        createdAt: true,
        entityType: true,
        entityId: true,
        actor: { select: { id: true, name: true } },
      },
    }),
    db.activityLog.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      details: r.details,
      at: r.createdAt,
      actor: r.actor ? { id: r.actor.id, name: r.actor.name } : null,
    })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  };
}
