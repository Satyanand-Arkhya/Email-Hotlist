"use client";

import Link from "next/link";
import { useState } from "react";
import { ListPlus, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/data/data-table";
import { Pill } from "@/components/data/pills";
import { useTableState } from "@/components/data/table-state";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { formatDate, formatDateTime } from "@/lib/format";
import { useList } from "@/lib/use-list";
import { ListPopup } from "./list-popup";
import { NewListPopup } from "./new-list-popup";

export interface MyListRow {
  id: string;
  name: string;
  addressCount: number;
  bouncedCount: number;
  createdAt: string;
  updatedAt: string;
}

type Open = { kind: "new" } | { kind: "list"; id: string } | null;

/** User – My Mailing Lists (PRD §4.2): category name and number of addresses; New Mailing List and New posting. */
export function MyListsScreen() {
  const t = useTableState({ sort: "name", order: "asc" });
  const list = useList<MyListRow>("/api/mailing-lists", t.params);
  const [open, setOpen] = useState<Open>(null);

  const columns: Column<MyListRow>[] = [
    { key: "name", label: "Category name", sort: "name", render: (l) => <span className="font-medium">{l.name}</span> },
    {
      key: "count",
      label: "Addresses",
      sort: "addresses",
      className: "text-right",
      render: (l) => (
        <span className="inline-flex items-center justify-end gap-2">
          {l.bouncedCount ? (
            <Pill tone="warn" title="Addresses marked Bounced">
              {l.bouncedCount} bounced
            </Pill>
          ) : null}
          <button
            type="button"
            className="-mx-1.5 rounded-md px-1.5 font-semibold text-brand tabular-nums underline decoration-dotted underline-offset-[3px] hover:bg-brand-soft hover:decoration-solid"
            aria-label={`${l.addressCount.toLocaleString("en-US")} addresses in ${l.name}`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen({ kind: "list", id: l.id });
            }}
          >
            {l.addressCount.toLocaleString("en-US")}
          </button>
        </span>
      ),
    },
    { key: "created", label: "Created", sort: "createdAt", render: (l) => formatDate(l.createdAt) },
    { key: "changed", label: "Last changed", sort: "updatedAt", render: (l) => formatDateTime(l.updatedAt) },
  ];

  return (
    <PageBody>
      <PageHeader
        title="My mailing lists"
        subtitle="Your mailing lists. Open one to see and add addresses, or post to it."
      >
        <SearchBox label="Search mailing lists" value={t.search} onChange={t.setSearch} />
        <Button asChild variant="outline">
          <Link href="/posting">
            <PenLine aria-hidden />
            New posting
          </Link>
        </Button>
        <Button onClick={() => setOpen({ kind: "new" })}>
          <ListPlus aria-hidden />
          New mailing list
        </Button>
      </PageHeader>

      <DataTable
        label="My mailing lists"
        columns={columns}
        rows={list.data?.items ?? null}
        total={list.data?.total ?? 0}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(l) => l.id}
        onRowClick={(l) => setOpen({ kind: "list", id: l.id })}
        rowLabel={(l) => `Open ${l.name}`}
        loading={list.loading}
        error={list.error?.message}
        onRetry={list.reload}
        empty={
          t.params.q
            ? "No mailing lists match your search."
            : "No mailing lists yet. Click New mailing list to create one."
        }
      />

      <NewListPopup
        open={open?.kind === "new"}
        onClose={() => setOpen(null)}
        onCreated={(id) => {
          list.reload();
          setOpen({ kind: "list", id }); // the new list opens straight away (PRD §4.2)
        }}
      />
      {open?.kind === "list" ? <ListPopup id={open.id} onClose={() => setOpen(null)} onChanged={list.reload} /> : null}
    </PageBody>
  );
}
