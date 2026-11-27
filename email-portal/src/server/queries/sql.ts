import "server-only";
import { Prisma } from "@/generated/prisma/client";

/**
 * Helpers for the few list queries written in SQL (sorting by computed counts). Every value goes in as a
 * parameter; ORDER BY only ever comes from a fixed map of column expressions, never from the request.
 */

/** Escapes LIKE wildcards so a search for "50%" or "a_b" matches those characters literally. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
}

export function orderBy<K extends string>(
  columns: Record<K, string>,
  sort: K,
  order: "asc" | "desc",
  tieBreak: string,
) {
  const dir = order === "asc" ? "ASC" : "DESC";
  return Prisma.raw(`ORDER BY ${columns[sort]} ${dir} NULLS LAST, ${tieBreak} ${dir}`);
}

export function limitOffset(q: { page: number; pageSize: number }) {
  return Prisma.sql`LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
}

export const where = (conditions: Prisma.Sql[]) =>
  conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
