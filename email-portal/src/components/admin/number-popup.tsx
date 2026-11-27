"use client";

import { DataTable, type Column } from "@/components/data/data-table";
import { ActivePill, DeletedPill, Pill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { ListNames, PostingStatusCell, type ListRef } from "@/components/data/posting-cells";
import { useTableState } from "@/components/data/table-state";
import { SearchBox } from "@/components/shell/page-header";
import { formatDate, formatDateTime } from "@/lib/format";
import type { RecipientCounts } from "@/lib/posting-status";
import { useList } from "@/lib/use-list";

export type NumberKind = "users" | "lists" | "sent" | "failed" | "bounced";

/* eslint-disable @typescript-eslint/no-explicit-any -- each kind renders its own row shape */
interface KindSpec {
  title: string;
  url: string;
  extra: Record<string, string>;
  sort: string;
  order: "asc" | "desc";
  columns: Column<any>[];
}

const subjectCol: Column<any> = { key: "subject", label: "Subject", sort: "subject", render: (r) => r.subject };
/** A date column; `field` is both the row property and the server sort key ("createdAt" or "date"). */
const dateCol = (field: "createdAt" | "date"): Column<any> => ({
  key: "date",
  label: "Date",
  sort: field,
  render: (r) => formatDateTime(r[field]),
});

const SPECS: Record<NumberKind, KindSpec> = {
  users: {
    title: "Users",
    url: "/api/admin/users",
    extra: {},
    sort: "name",
    order: "asc",
    columns: [
      { key: "name", label: "Name", sort: "name", render: (u) => u.name },
      { key: "email", label: "Email", sort: "email", render: (u) => u.email },
      { key: "status", label: "Status", sort: "status", render: (u) => <ActivePill active={u.isActive} /> },
      { key: "last", label: "Last active", sort: "lastActive", render: (u) => formatDateTime(u.lastActiveAt) },
    ],
  },
  lists: {
    title: "Mailing lists",
    url: "/api/admin/mailing-lists",
    extra: {},
    sort: "name",
    order: "asc",
    columns: [
      {
        key: "name",
        label: "Category",
        sort: "name",
        render: (l) => (
          <span className="flex items-center gap-2">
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
        render: (l) => l.addressCount,
      },
      { key: "created", label: "Created", sort: "createdAt", render: (l) => formatDate(l.createdAt) },
    ],
  },
  sent: {
    title: "Emails sent",
    url: "/api/admin/emails",
    extra: { status: "sent" },
    sort: "createdAt",
    order: "desc",
    columns: [
      subjectCol,
      { key: "from", label: "From", sort: "user", render: (p) => p.userName },
      {
        key: "lists",
        label: "Mailing lists",
        render: (p) => <ListNames lists={p.lists as ListRef[]} sendToAll={p.sendToAll} />,
      },
      dateCol("createdAt"),
      {
        key: "status",
        label: "Status",
        sort: "status",
        render: (p) => <PostingStatusCell counts={p.counts as RecipientCounts} recipientCount={p.recipientCount} />,
      },
    ],
  },
  failed: {
    title: "Failed addresses",
    url: "/api/admin/emails",
    extra: { status: "failed" },
    sort: "date",
    order: "desc",
    columns: [
      { key: "email", label: "Address", sort: "email", render: (r) => r.email },
      { key: "user", label: "User", sort: "user", render: (r) => r.userName },
      { key: "lists", label: "Mailing list", render: (r) => <ListNames lists={r.lists as ListRef[]} /> },
      {
        key: "reason",
        label: "Reason",
        sort: "reason",
        className: "min-w-48 whitespace-normal",
        render: (r) => r.reason,
      },
      dateCol("date"),
      subjectCol,
    ],
  },
  bounced: {
    title: "Bounced addresses",
    url: "/api/admin/removed-emails",
    extra: {},
    sort: "date",
    order: "desc",
    columns: [
      { key: "email", label: "Address", sort: "email", render: (r) => r.email },
      { key: "user", label: "User", sort: "user", render: (r) => r.userName },
      { key: "list", label: "Mailing list", render: (r) => <ListNames lists={[r.list as ListRef]} /> },
      {
        key: "reason",
        label: "Reason",
        sort: "reason",
        render: (r) => <Pill tone="warn">{r.reason === "NOT_FOUND" ? "Does not exist" : "Bounced"}</Pill>,
      },
      dateCol("date"),
      subjectCol,
    ],
  },
};
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Admin – List popup (PRD §4.2): the items behind a number (dashboard totals, a user's mailing lists / sent /
 * failed). Search and sorting; rows are shown in place and never open another popup.
 */
export function NumberPopup({
  kind,
  userId,
  userName,
  onClose,
}: {
  kind: NumberKind;
  userId?: string;
  userName?: string;
  onClose: () => void;
}) {
  const spec = SPECS[kind];
  const t = useTableState({ sort: spec.sort, order: spec.order });
  const list = useList<{ id: string }>(spec.url, {
    ...t.params,
    extra: { ...spec.extra, ...(userId ? { userId } : {}) },
  });
  const title = userName ? `${spec.title} — ${userName}` : spec.title;
  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={title}
      description={list.data ? `${list.data.total.toLocaleString("en-US")} in total` : "Loading…"}
    >
      <div className="flex flex-col gap-3">
        <SearchBox label={`Search ${spec.title.toLowerCase()}`} value={t.search} onChange={t.setSearch} />
        <DataTable
          label={title}
          columns={spec.columns}
          rows={list.data?.items ?? null}
          total={list.data?.total ?? 0}
          page={t.page}
          onPage={t.setPage}
          sort={t.sort}
          onSort={t.setSort}
          rowKey={(r) => r.id}
          loading={list.loading && !list.data}
          error={list.error?.message}
          onRetry={list.reload}
          empty="Nothing here."
        />
      </div>
    </Popup>
  );
}
