import { z } from "zod";

/** PRD §9.1: every list route accepts sort, order, page and pageSize (1–500, default 10). */
export const PAGE_SIZE_DEFAULT = 10;
export const PAGE_SIZE_MAX = 500;

/**
 * Query schema for a list route. `sortable` is the whitelist of column names; anything else is refused,
 * so a request can never sort by (and probe) a column such as passwordHash (UI-025).
 */
export function listQuery<const S extends readonly [string, ...string[]]>(sortable: S, defaultSort: S[number]) {
  return z.object({
    sort: z.enum(sortable).default(defaultSort),
    order: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
    q: z.string().trim().max(200).optional(),
  });
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** skip/take for Prisma from a parsed list query. */
export function pageWindow(q: { page: number; pageSize: number }) {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
}
