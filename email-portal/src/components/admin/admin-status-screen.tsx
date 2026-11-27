"use client";

import { useState } from "react";
import { TabCount, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, TabbedPanel, TableToolbar, type Column } from "@/components/data/data-table";
import { Pill } from "@/components/data/pills";
import { ListNames, PostingStatusCell, type ListRef } from "@/components/data/posting-cells";
import { useTableState } from "@/components/data/table-state";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { PostingPopup } from "@/components/status/posting-popup";
import { formatDateTime } from "@/lib/format";
import type { RecipientCounts } from "@/lib/posting-status";
import { useList, useListTotal } from "@/lib/use-list";
import { UserFilter } from "./user-filter";

interface PostingRow {
  id: string;
  subject: string;
  userName: string;
  createdAt: string;
  sendToAll: boolean;
  recipientCount: number;
  counts: RecipientCounts;
  lists: ListRef[];
}
interface FailedRow {
  id: string;
  email: string;
  userName: string;
  reason: string;
  date: string;
  emailId: string;
  subject: string;
  lists: ListRef[];
}
interface BouncedRow {
  id: string;
  email: string;
  userName: string;
  reason: "BOUNCED" | "NOT_FOUND";
  date: string;
  emailId: string;
  subject: string;
  list: ListRef;
}

type Tab = "all" | "sent" | "failed" | "bounced";

/**
 * Admin – Status (PRD F9, §4.2): every user's emails in All, Sent, Failed and Bounced tabs, with a user filter and
 * search. Opening an email shows the message, its lists and each recipient's status (view only).
 */
export function AdminStatusScreen() {
  const [tab, setTab] = useState<Tab>("all");
  const [userId, setUserId] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const filter = userId || undefined;

  const all = useListTotal("/api/admin/emails", { status: "all", userId: filter });
  const sent = useListTotal("/api/admin/emails", { status: "sent", userId: filter });
  const failed = useListTotal("/api/admin/emails", { status: "failed", userId: filter }, "date");
  const bounced = useListTotal("/api/admin/removed-emails", { userId: filter }, "date");

  return (
    <PageBody>
      <PageHeader
        title="Status"
        subtitle="Every email every user has sent. Open one to see the message and what happened to each address (view only)."
      >
        <UserFilter value={userId} onChange={setUserId} />
      </PageHeader>
      <TabbedPanel>
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-w-0">
          <TabsList>
            <TabsTrigger value="all">
              All <TabCount n={all.total} />
            </TabsTrigger>
            <TabsTrigger value="sent">
              Sent <TabCount n={sent.total} />
            </TabsTrigger>
            <TabsTrigger value="failed">
              Failed <TabCount n={failed.total} />
            </TabsTrigger>
            <TabsTrigger value="bounced">
              Bounced <TabCount n={bounced.total} />
            </TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            <Postings status="all" userId={filter} onOpen={setOpen} />
          </TabsContent>
          <TabsContent value="sent">
            <Postings status="sent" userId={filter} onOpen={setOpen} />
          </TabsContent>
          <TabsContent value="failed">
            <Failed userId={filter} onOpen={setOpen} />
          </TabsContent>
          <TabsContent value="bounced">
            <Bounced userId={filter} onOpen={setOpen} />
          </TabsContent>
        </Tabs>
      </TabbedPanel>
      {open ? <PostingPopup id={open} base="/api/admin/emails" showSender onClose={() => setOpen(null)} /> : null}
    </PageBody>
  );
}

function SubjectButton({ subject, onClick }: { subject: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left font-semibold text-brand underline-offset-2 hover:underline"
    >
      {subject}
    </button>
  );
}

function Postings({
  status,
  userId,
  onOpen,
}: {
  status: "all" | "sent";
  userId?: string;
  onOpen: (id: string) => void;
}) {
  const t = useTableState({ sort: "createdAt", order: "desc" });
  const list = useList<PostingRow>("/api/admin/emails", { ...t.params, extra: { status, userId } });
  const columns: Column<PostingRow>[] = [
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (r) => <span className="font-semibold">{r.subject}</span>,
    },
    { key: "from", label: "From", sort: "user", render: (r) => r.userName },
    { key: "lists", label: "Mailing lists", render: (r) => <ListNames lists={r.lists} sendToAll={r.sendToAll} /> },
    { key: "date", label: "Date and time", sort: "createdAt", render: (r) => formatDateTime(r.createdAt) },
    {
      key: "status",
      label: "Status",
      sort: "status",
      render: (r) => <PostingStatusCell counts={r.counts} recipientCount={r.recipientCount} />,
    },
  ];
  return (
    <>
      <TableToolbar>
        <SearchBox label="Search by subject" value={t.search} onChange={t.setSearch} />
      </TableToolbar>
      <DataTable
        bare
        label={status === "all" ? "All emails" : "Sent emails"}
        columns={columns}
        rows={list.data?.items ?? null}
        total={list.data?.total ?? 0}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(r) => r.id}
        onRowClick={(r) => onOpen(r.id)}
        rowLabel={(r) => `Open ${r.subject}`}
        loading={list.loading && !list.data}
        error={list.error?.message}
        onRetry={list.reload}
        empty="No emails."
      />
    </>
  );
}

function Failed({ userId, onOpen }: { userId?: string; onOpen: (id: string) => void }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<FailedRow>("/api/admin/emails", { ...t.params, extra: { status: "failed", userId } });
  const columns: Column<FailedRow>[] = [
    { key: "email", label: "Address", sort: "email", render: (r) => r.email },
    { key: "user", label: "User", sort: "user", render: (r) => r.userName },
    { key: "lists", label: "Mailing list", render: (r) => <ListNames lists={r.lists} /> },
    {
      key: "reason",
      label: "Reason",
      sort: "reason",
      className: "min-w-48 whitespace-normal",
      render: (r) => r.reason,
    },
    { key: "date", label: "Date", sort: "date", render: (r) => formatDateTime(r.date) },
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (r) => <SubjectButton subject={r.subject} onClick={() => onOpen(r.emailId)} />,
    },
  ];
  return (
    <>
      <TableToolbar>
        <SearchBox label="Search failed addresses" value={t.search} onChange={t.setSearch} />
      </TableToolbar>
      <DataTable
        bare
        label="Failed addresses"
        columns={columns}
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
        empty="No failed addresses."
      />
    </>
  );
}

function Bounced({ userId, onOpen }: { userId?: string; onOpen: (id: string) => void }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<BouncedRow>("/api/admin/removed-emails", { ...t.params, extra: { userId } });
  const columns: Column<BouncedRow>[] = [
    { key: "email", label: "Address", sort: "email", render: (r) => r.email },
    { key: "user", label: "User", sort: "user", render: (r) => r.userName },
    { key: "list", label: "Mailing list", render: (r) => <ListNames lists={[r.list]} /> },
    {
      key: "reason",
      label: "Reason",
      sort: "reason",
      render: (r) => <Pill tone="warn">{r.reason === "NOT_FOUND" ? "Does not exist" : "Bounced"}</Pill>,
    },
    { key: "date", label: "Date", sort: "date", render: (r) => formatDateTime(r.date) },
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (r) => <SubjectButton subject={r.subject} onClick={() => onOpen(r.emailId)} />,
    },
  ];
  return (
    <>
      <TableToolbar>
        <SearchBox label="Search bounced addresses" value={t.search} onChange={t.setSearch} />
      </TableToolbar>
      <DataTable
        bare
        label="Bounced addresses"
        columns={columns}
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
        empty="No bounced addresses."
      />
    </>
  );
}
