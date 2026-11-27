"use client";

import { useEffect, useState } from "react";
import { usePageSize } from "@/lib/page-size";
import type { SortState } from "./data-table";

/**
 * Sort, page and search for one table. Sorting, searching or changing rows per page goes back to page 1
 * (PRD §5.5). The search box waits briefly after typing before asking the server.
 */
export function useTableState(initial: SortState) {
  const pageSize = usePageSize();
  const [sort, setSortState] = useState<SortState>(initial);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const next = search.trim();
    // Only a real change of the search text goes back to page 1 (not the first render, not extra spaces).
    if (next === q) return;
    const t = setTimeout(() => {
      setQ(next);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search, q]);

  const [lastSize, setLastSize] = useState(pageSize);
  if (lastSize !== pageSize) {
    setLastSize(pageSize);
    setPage(1);
  }

  return {
    sort,
    setSort: (s: SortState) => {
      setSortState(s);
      setPage(1);
    },
    page,
    setPage,
    search,
    setSearch,
    params: { sort: sort.sort, order: sort.order, page, pageSize, q: q || undefined },
  };
}
