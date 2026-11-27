"use client";

import { useSyncExternalStore } from "react";

/**
 * Rows per page (PRD §5.5): 10 by default; 5, 10, 20 or a custom number from 1 to 500. One choice for every table,
 * kept until the person logs out (stored for this browser tab and cleared on log out).
 */
export const PAGE_SIZES = [5, 10, 20] as const;
export const PAGE_SIZE_DEFAULT = 10;
export const PAGE_SIZE_MAX = 500;
const KEY = "ep.pageSize";
const listeners = new Set<() => void>();

function read(): number {
  try {
    const n = Number(sessionStorage.getItem(KEY));
    return Number.isInteger(n) && n >= 1 && n <= PAGE_SIZE_MAX ? n : PAGE_SIZE_DEFAULT;
  } catch {
    return PAGE_SIZE_DEFAULT;
  }
}

export function setPageSize(n: number): void {
  try {
    sessionStorage.setItem(KEY, String(n));
  } catch {
    // Storage blocked: the choice still applies until the page is reloaded.
  }
  listeners.forEach((l) => l());
}

export function clearPageSize(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
  listeners.forEach((l) => l());
}

export function usePageSize(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => PAGE_SIZE_DEFAULT,
  );
}

/** Page numbers to show: all when ≤ 7, otherwise first, last and around the current one with "…" between. */
export function pageList(current: number, last: number): (number | "…")[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const keep = [...new Set([1, last, current - 1, current, current + 1])]
    .filter((p) => p >= 1 && p <= last)
    .sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const p of keep) {
    if (p - prev > 1) out.push("…");
    out.push(p);
    prev = p;
  }
  return out;
}
