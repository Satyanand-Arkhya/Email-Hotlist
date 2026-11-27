"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/data/data-table";
import { ActivePill } from "@/components/data/pills";
import { useTableState } from "@/components/data/table-state";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { formatDateTime } from "@/lib/format";
import { useList } from "@/lib/use-list";
import { AddUserPopup } from "./add-user-popup";
import { UserAddressesPopup } from "./user-addresses-popup";
import { UserPopup } from "./user-popup";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  listCount: number;
  totalAddresses: number;
  lastActiveAt: string | null;
}

/** The one popup that's open (PRD §4.1: only one at a time). */
type Open = { kind: "add" } | { kind: "user"; id: string } | { kind: "addresses"; id: string; name: string } | null;

/** Admin › Users (PRD §4.2): table of users; search and Add user on the title row; click a user to open them. */
export function UsersScreen() {
  const t = useTableState({ sort: "name", order: "asc" });
  const list = useList<UserRow>("/api/admin/users", t.params);
  const [open, setOpen] = useState<Open>(null);

  const columns: Column<UserRow>[] = [
    { key: "name", label: "Name", sort: "name", render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", label: "Email", sort: "email", render: (u) => u.email },
    { key: "status", label: "Status", sort: "status", render: (u) => <ActivePill active={u.isActive} /> },
    { key: "lists", label: "Mailing lists", sort: "lists", className: "text-right", render: (u) => u.listCount },
    {
      key: "total",
      label: "Total emails",
      sort: "totalEmails",
      className: "text-right",
      render: (u) => (
        <button
          type="button"
          className="-mx-1.5 rounded-md px-1.5 font-semibold text-brand tabular-nums underline decoration-dotted underline-offset-[3px] hover:bg-brand-soft hover:decoration-solid"
          aria-label={`${u.totalAddresses.toLocaleString("en-US")} email addresses in ${u.name}'s mailing lists`}
          onClick={(e) => {
            e.stopPropagation(); // the number opens its own list, not the user popup
            setOpen({ kind: "addresses", id: u.id, name: u.name });
          }}
        >
          {u.totalAddresses.toLocaleString("en-US")}
        </button>
      ),
    },
    { key: "last", label: "Last active", sort: "lastActive", render: (u) => formatDateTime(u.lastActiveAt) },
  ];

  return (
    <PageBody>
      <PageHeader
        title="Users"
        subtitle="Everyone who can log in. Click a user to see everything they have done; click a number to see the items behind it."
      >
        <SearchBox label="Search users" value={t.search} onChange={t.setSearch} />
        <Button onClick={() => setOpen({ kind: "add" })}>
          <UserPlus aria-hidden />
          Add user
        </Button>
      </PageHeader>

      <DataTable
        label="Users"
        columns={columns}
        rows={list.data?.items ?? null}
        total={list.data?.total ?? 0}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(u) => u.id}
        onRowClick={(u) => setOpen({ kind: "user", id: u.id })}
        rowLabel={(u) => `Open ${u.name}`}
        loading={list.loading}
        error={list.error?.message}
        onRetry={list.reload}
        empty={t.params.q ? "No users match your search." : "No users yet. Click Add user to add the first one."}
      />

      <AddUserPopup open={open?.kind === "add"} onClose={() => setOpen(null)} onAdded={list.reload} />
      {open?.kind === "user" ? <UserPopup id={open.id} onClose={() => setOpen(null)} onChanged={list.reload} /> : null}
      {open?.kind === "addresses" ? (
        <UserAddressesPopup id={open.id} name={open.name} onClose={() => setOpen(null)} />
      ) : null}
    </PageBody>
  );
}
