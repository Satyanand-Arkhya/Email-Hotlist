"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest, type ApiErrorBody } from "./api-client";

export interface PageData<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListParams {
  sort: string;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
  q?: string;
  /** Extra filters, e.g. { status: "failed", userId }. Empty values are left out. */
  extra?: Record<string, string | undefined>;
}

export function listUrl(base: string, p: ListParams): string {
  const qs = new URLSearchParams({ sort: p.sort, order: p.order, page: String(p.page), pageSize: String(p.pageSize) });
  if (p.q) qs.set("q", p.q);
  for (const [k, v] of Object.entries(p.extra ?? {})) if (v) qs.set(k, v);
  return `${base}?${qs.toString()}`;
}

/**
 * Loads one page of a server-side list (sorting and paging are done by the database, PRD §9.1).
 * Older answers that arrive late are ignored, so the table always shows the latest request.
 */
export function useList<T>(base: string | null, params: ListParams) {
  const url = base ? listUrl(base, params) : null;
  const [state, setState] = useState<{ url: string | null; data: PageData<T> | null; error: ApiErrorBody | null }>({
    url: null,
    data: null,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void apiRequest<PageData<T>>("GET", url).then((res) => {
      if (cancelled) return;
      setState(res.ok ? { url, data: res.data, error: null } : { url, data: null, error: res.error });
    });
    return () => {
      cancelled = true;
    };
  }, [url, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const loading = url !== null && state.url !== url;
  return { data: state.data, error: state.error, loading, reload };
}

/** Loads one object (for example a user's details). */
export function useResource<T>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: ApiErrorBody | null }>({
    url: null,
    data: null,
    error: null,
  });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    void apiRequest<T>("GET", url).then((res) => {
      if (!cancelled) setState(res.ok ? { url, data: res.data, error: null } : { url, data: null, error: res.error });
    });
    return () => {
      cancelled = true;
    };
  }, [url, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data: state.data, error: state.error, loading: url !== null && state.url !== url, reload };
}

/** Just the number of items in a list (one-row request), e.g. for the count on a tab. */
export function useListTotal(base: string | null, extra?: Record<string, string | undefined>, sort = "createdAt") {
  const r = useList<unknown>(base, { sort, order: "desc", page: 1, pageSize: 1, extra });
  return { total: r.data?.total ?? null, reload: r.reload };
}
