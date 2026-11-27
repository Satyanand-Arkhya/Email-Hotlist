"use client";

import { useState } from "react";
import { DataTable, type Column } from "@/components/data/data-table";
import { DeletedPill } from "@/components/data/pills";
import { useTableState } from "@/components/data/table-state";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { formatDate, formatDateTime } from "@/lib/format";
import { useList } from "@/lib/use-list";
import { AdminListPopup } from "./admin-list-popup";
import { UserFilter } from "./user-filter";

interface Row {
  id: string;
  name: string;
  ownerName: string;
  addressCount: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/**
 * Admin – Mailing lists (PRD F8, §4.2): every user's lists — category, owner, total emails (opens the list),
 * created and last changed; lists the owner deleted are kept and labelled Deleted; user filter; search. View only.
 */
export function AdminListsScreen() {
  const t = useTableState({ sort: "name", order: "asc" });
  const [userId, setUserId] = useState("");
  const list = useList<Row>("/api/admin/mailing-lists", { ...t.params, extra: { userId: userId || undefined } });
  const [open, setOpen] = useState<string | null>(null);

  const columns: Column<Row>[] = [
    {
      key: "name",
      label: "Category",
      sort: "name",
      render: (l) => (
        <span className="flex items-center gap-2 font-medium">
          {l.name}
          {l.deletedAt ? <DeletedPill /> : null}
        </span>
      ),
    },
    { key: "owner", label: "Owner", sort: "owner", render: (l) => l.ownerName },
    {
      key: "count",
      label: "Total emails",
      sort: "addresses",
      className: "text-right",
      render: (l) => (
        <button
          type="button"
          aria-label={`${l.addressCount.toLocaleString("en-US")} addresses in ${l.name}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(l.id);
          }}
          className="-mx-1.5 rounded-md px-1.5 font-semibold text-brand tabular-nums underline decoration-dotted underline-offset-[3px] hover:bg-brand-soft hover:decoration-solid"
        >
          {l.addressCount.toLocaleString("en-US")}
        </button>
      ),
    },
    { key: "created", label: "Created", sort: "createdAt", render: (l) => formatDate(l.createdAt) },
    {
      key: "changed",
      label: "Last changed",
      sort: "updatedAt",
      render: (l) => formatDateTime(l.deletedAt ?? l.updatedAt),
    },
  ];

  return (
    <PageBody>
      <PageHeader
        title="Mailing lists"
        subtitle="Every mailing list of every user. Open one to see its addresses and the emails sent to it (view only)."
      >
        <UserFilter
          value={userId}
          onChange={(v) => {
            setUserId(v);
            t.setPage(1);
          }}
        />
        <SearchBox label="Search mailing lists" value={t.search} onChange={t.setSearch} />
      </PageHeader>
      <DataTable
        label="All mailing lists"
        columns={columns}
        rows={list.data?.items ?? null}
        total={list.data?.total ?? 0}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(l) => l.id}
        onRowClick={(l) => setOpen(l.id)}
        rowLabel={(l) => `Open ${l.name}`}
        loading={list.loading && !list.data}
        error={list.error?.message}
        onRetry={list.reload}
        empty={t.params.q || userId ? "No mailing lists match." : "No mailing lists yet."}
      />
      {open ? <AdminListPopup id={open} onClose={() => setOpen(null)} /> : null}
    </PageBody>
  );
}
