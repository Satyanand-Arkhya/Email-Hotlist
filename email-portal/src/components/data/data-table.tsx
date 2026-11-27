"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { PAGE_SIZE_MAX, PAGE_SIZES, pageList, setPageSize, usePageSize } from "@/lib/page-size";

export interface Column<T> {
  key: string;
  label: string;
  /** Server sort key; columns without one (e.g. buttons) can't be sorted (PRD §5.5). */
  sort?: string;
  /** Custom heading content (e.g. a select-all checkbox); `label` still names the column. */
  header?: React.ReactNode;
  className?: string;
  render: (row: T) => React.ReactNode;
}

export interface SortState {
  sort: string;
  order: "asc" | "desc";
}

interface Props<T> {
  label: string;
  columns: Column<T>[];
  rows: T[] | null;
  total: number;
  page: number;
  onPage: (page: number) => void;
  sort: SortState;
  onSort: (s: SortState) => void;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty: string;
  /** Shown inside the panel above the table (tabs, a title bar, tick-box actions…). */
  top?: React.ReactNode;
  /** The table already sits inside a panel: no own border or corners. */
  bare?: boolean;
}

/**
 * Every table in the portal (PRD §4.1, §5.5): click a heading to sort ascending, again for descending (arrow shows
 * the current sort); 10 rows per page by default with Rows per page (5, 10, 20, Custom 1–500), "Showing a–b of N",
 * Previous / page numbers / Next. Sorting and paging happen on the server.
 */
export function DataTable<T>(p: Props<T>) {
  const pageSize = usePageSize();
  const last = Math.max(1, Math.ceil(p.total / pageSize));
  const from = p.total === 0 ? 0 : (p.page - 1) * pageSize + 1;
  const to = Math.min(p.page * pageSize, p.total);

  function clickHeading(key: string) {
    const order = p.sort.sort === key && p.sort.order === "asc" ? "desc" : "asc";
    p.onSort({ sort: key, order });
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col overflow-hidden bg-surface text-ink",
        !p.bare && "rounded-xl border border-line",
      )}
    >
      {p.top}
      {p.error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-line bg-bad-soft px-[18px] py-2.5 text-[0.9rem] text-bad"
        >
          <span>{p.error}</span>
          {p.onRetry ? (
            <button type="button" onClick={p.onRetry} className="font-semibold underline underline-offset-2">
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table
          className="w-full min-w-max border-collapse text-[0.92rem]"
          aria-label={p.label}
          aria-busy={p.loading || undefined}
        >
          <thead className="text-left">
            <tr>
              {p.columns.map((c) => {
                const active = c.sort && p.sort.sort === c.sort;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={
                      active ? (p.sort.order === "asc" ? "ascending" : "descending") : c.sort ? "none" : undefined
                    }
                    className={cn(
                      "h-11 border-b border-line px-[18px] align-middle text-[0.72rem] font-semibold tracking-[0.06em] whitespace-nowrap text-subtle uppercase",
                      c.className,
                    )}
                  >
                    {c.header ? (
                      c.header
                    ) : c.sort ? (
                      <button
                        type="button"
                        onClick={() => clickHeading(c.sort!)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-sm uppercase hover:text-ink focus-visible:outline-2 focus-visible:outline-brand",
                          active && "text-ink",
                        )}
                        title={`Sort by ${c.label.toLowerCase()}`}
                      >
                        {c.label}
                        {active ? (
                          p.sort.order === "asc" ? (
                            <ArrowUp className="size-3 text-brand" aria-hidden />
                          ) : (
                            <ArrowDown className="size-3 text-brand" aria-hidden />
                          )
                        ) : (
                          <ArrowUpDown className="size-3 opacity-40" aria-hidden />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {p.rows === null || (p.loading && p.rows.length === 0) ? (
              <tr>
                <td colSpan={p.columns.length} className="px-[18px] py-9 text-center text-subtle">
                  {p.error ? "" : "Loading…"}
                </td>
              </tr>
            ) : p.rows.length === 0 ? (
              <tr>
                <td colSpan={p.columns.length} className="px-[18px] py-9 text-center text-subtle">
                  {p.empty}
                </td>
              </tr>
            ) : (
              p.rows.map((row) => (
                <tr
                  key={p.rowKey(row)}
                  onClick={p.onRowClick ? () => p.onRowClick!(row) : undefined}
                  onKeyDown={
                    p.onRowClick
                      ? (e) => {
                          if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                            e.preventDefault();
                            p.onRowClick!(row);
                          }
                        }
                      : undefined
                  }
                  tabIndex={p.onRowClick ? 0 : undefined}
                  aria-label={p.onRowClick && p.rowLabel ? p.rowLabel(row) : undefined}
                  className={cn(
                    "border-b border-line last:border-b-0",
                    p.onRowClick &&
                      "cursor-pointer hover:bg-sunk focus-visible:bg-brand-soft focus-visible:outline-none",
                    p.loading && "opacity-60",
                  )}
                >
                  {p.columns.map((c) => (
                    <td key={c.key} className={cn("px-[18px] py-3 align-middle", c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {p.total > 0 ? (
        <Pager page={p.page} last={last} from={from} to={to} total={p.total} onPage={p.onPage} pageSize={pageSize} />
      ) : null}
    </div>
  );
}

function Pager(p: {
  page: number;
  last: number;
  from: number;
  to: number;
  total: number;
  pageSize: number;
  onPage: (n: number) => void;
}) {
  const isCustom = !(PAGE_SIZES as readonly number[]).includes(p.pageSize);
  const [custom, setCustom] = useState<boolean>(isCustom);
  const [draft, setDraft] = useState(String(p.pageSize));
  const [problem, setProblem] = useState<string | null>(null);

  function applyCustom() {
    const n = Number(draft);
    if (!Number.isInteger(n) || n < 1 || n > PAGE_SIZE_MAX) {
      setProblem(`Use a whole number from 1 to ${PAGE_SIZE_MAX}.`);
      return;
    }
    setProblem(null);
    setPageSize(n);
    p.onPage(1);
  }

  const btn =
    "inline-flex h-8 min-w-8 items-center justify-center rounded-[7px] border border-line bg-surface px-2 text-ink tabular-nums hover:border-brand hover:text-brand disabled:pointer-events-none disabled:opacity-45";
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-t border-line px-3.5 py-2.5 text-[0.84rem] text-subtle"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          Rows per page
          <select
            className="h-8 rounded-[7px] border border-line bg-surface px-1.5 text-ink"
            value={custom || isCustom ? "custom" : String(p.pageSize)}
            onChange={(e) => {
              if (e.target.value === "custom") {
                setCustom(true);
                setDraft(String(p.pageSize));
                return;
              }
              setCustom(false);
              setProblem(null);
              setPageSize(Number(e.target.value));
              p.onPage(1);
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </label>
        {custom || isCustom ? (
          <input
            type="number"
            min={1}
            max={PAGE_SIZE_MAX}
            step={1}
            inputMode="numeric"
            aria-label={`Custom rows per page (1 to ${PAGE_SIZE_MAX})`}
            aria-invalid={problem ? true : undefined}
            className="h-8 w-[72px] rounded-[7px] border border-line bg-surface px-2 text-ink"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyCustom();
            }}
            onBlur={applyCustom}
          />
        ) : null}
        <span>
          Showing {p.from.toLocaleString("en-US")}–{p.to.toLocaleString("en-US")} of {p.total.toLocaleString("en-US")}
        </span>
        {problem ? (
          <span role="alert" className="text-destructive">
            {problem}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} disabled={p.page <= 1} onClick={() => p.onPage(p.page - 1)}>
          ‹ Previous
        </button>
        {pageList(p.page, p.last).map((n, i) =>
          n === "…" ? (
            <span key={`gap-${i}`} className="px-1">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={cn(
                btn,
                n === p.page &&
                  "border-brand bg-brand font-semibold text-brand-ink hover:bg-brand hover:text-brand-ink",
              )}
              aria-current={n === p.page ? "page" : undefined}
              aria-label={n === p.page ? `Page ${n}, current page` : `Page ${n}`}
              onClick={() => p.onPage(n)}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className={btn} disabled={p.page >= p.last} onClick={() => p.onPage(p.page + 1)}>
          Next ›
        </button>
      </div>
    </nav>
  );
}

/** A strip inside a table panel, above the table: search on the right, actions on the left (prototype .bulk). */
export function TableToolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("flex flex-wrap items-center justify-end gap-2 border-b border-line px-[18px] py-2.5", className)}
    >
      {children}
    </div>
  );
}

/** Tabs + table in one panel (prototype: tab strip at the top of the panel). */
export function TabbedPanel({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface text-ink">{children}</div>;
}
