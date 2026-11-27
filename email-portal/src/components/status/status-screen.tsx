"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabCount, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormMessage } from "@/components/auth/form-parts";
import { DataTable, TabbedPanel, TableToolbar, type Column } from "@/components/data/data-table";
import { Pill } from "@/components/data/pills";
import { ListNames, PostingStatusCell, type ListRef } from "@/components/data/posting-cells";
import { useTableState } from "@/components/data/table-state";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { apiRequest } from "@/lib/api-client";
import { formatDateTime, plural } from "@/lib/format";
import type { PostingStatus, RecipientCounts } from "@/lib/posting-status";
import { useList, useListTotal } from "@/lib/use-list";
import { PostingPopup } from "./posting-popup";

export type StatusTab = "sent" | "failed" | "bounced";

interface SentRow {
  id: string;
  subject: string;
  createdAt: string;
  sendToAll: boolean;
  recipientCount: number;
  counts: RecipientCounts;
  status: PostingStatus;
  lists: ListRef[];
}

interface FailedRow {
  id: string;
  email: string;
  reason: string;
  date: string;
  emailId: string;
  subject: string;
  lists: ListRef[];
}

interface BouncedRow {
  id: string;
  email: string;
  reason: "BOUNCED" | "NOT_FOUND";
  date: string;
  emailId: string;
  subject: string;
  list: ListRef;
}

/**
 * User – Status (PRD F15, §4.2): Sent, Failed and Bounced tabs. Clicking a posting opens it in a popup; the page
 * keeps its tab, filters and scroll position. No New posting button on this page.
 */
export function StatusScreen({ initialTab, initialPosting }: { initialTab: StatusTab; initialPosting: string | null }) {
  const [tab, setTab] = useState<StatusTab>(initialTab);
  const [open, setOpen] = useState<string | null>(initialPosting);

  // Numbers on the tabs (prototype); refreshed after deleting failed addresses.
  const sent = useListTotal("/api/emails", { status: "sent" });
  const failed = useListTotal("/api/emails", { status: "failed" }, "date");
  const bounced = useListTotal("/api/removed-emails", undefined, "date");

  const subtitle = {
    sent: "Postings that reached at least one person (even if some addresses failed), and ones still sending. Click one to see the message and what happened to each address.",
    failed:
      "Addresses that couldn\u2019t be reached, one per row. Tick and delete the ones you don\u2019t need; deleting removes them for good.",
    bounced:
      "Addresses that bounced or don\u2019t exist. They stay in their mailing lists, marked Bounced, until you remove them.",
  }[tab];

  return (
    <PageBody>
      <PageHeader title="Status" subtitle={subtitle} />
      <TabbedPanel>
        <Tabs value={tab} onValueChange={(v) => setTab(v as StatusTab)} className="min-w-0">
          <TabsList>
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
          <TabsContent value="sent">
            <SentTab onOpen={setOpen} />
          </TabsContent>
          <TabsContent value="failed">
            <FailedTab onOpen={setOpen} onChanged={failed.reload} />
          </TabsContent>
          <TabsContent value="bounced">
            <BouncedTab onOpen={setOpen} />
          </TabsContent>
        </Tabs>
      </TabbedPanel>
      {open ? <PostingPopup id={open} base="/api/emails" onClose={() => setOpen(null)} /> : null}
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

function SentTab({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTableState({ sort: "createdAt", order: "desc" });
  const list = useList<SentRow>("/api/emails", { ...t.params, extra: { status: "sent" } });
  const { reload } = list;
  const anySending = list.data?.items.some((i) => i.status === "sending") ?? false;
  // Progress (PRD F15): refresh while any posting on this page is still sending.
  useEffect(() => {
    if (!anySending) return;
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [anySending, reload]);

  const columns: Column<SentRow>[] = [
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (r) => <span className="font-semibold">{r.subject}</span>,
    },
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
        label="Sent"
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
        empty={t.params.q ? "No postings match your search." : "Nothing sent yet."}
      />
    </>
  );
}

function FailedTab({ onOpen, onChanged }: { onOpen: (id: string) => void; onChanged: () => void }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<FailedRow>("/api/emails", { ...t.params, extra: { status: "failed" } });
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [allPages, setAllPages] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const total = list.data?.total ?? 0;
  const selectedCount = allPages ? total : chosen.size;

  function toggle(id: string, on: boolean) {
    setAllPages(false);
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function confirmDelete() {
    setBusy(true);
    const res = await apiRequest<{ deleted: number }>(
      "DELETE",
      "/api/emails",
      allPages ? { all: true } : { ids: [...chosen] },
    );
    setBusy(false);
    setConfirming(false);
    if (res.ok) {
      setNotice({ kind: "info", text: `Deleted ${plural(res.data.deleted, "failed address", "failed addresses")}.` });
      setChosen(new Set());
      setAllPages(false);
      list.reload();
      onChanged();
    } else {
      setNotice({ kind: "error", text: res.error.message });
      list.reload();
    }
  }

  const columns: Column<FailedRow>[] = [
    {
      key: "pick",
      label: "Select",
      className: "w-10",
      header: (
        <input
          type="checkbox"
          aria-label="Select all failed addresses (all pages)"
          checked={allPages && total > 0}
          disabled={total === 0}
          onChange={(e) => {
            setAllPages(e.target.checked);
            setChosen(new Set());
          }}
          className="size-4 accent-brand"
        />
      ),
      render: (r) => (
        <input
          type="checkbox"
          aria-label={`Select ${r.email}`}
          checked={allPages || chosen.has(r.id)}
          onChange={(e) => toggle(r.id, e.target.checked)}
          onClick={(e) => e.stopPropagation()} // ticking never opens the popup
          className="size-4 accent-brand"
        />
      ),
    },
    { key: "email", label: "Email", sort: "email", render: (r) => r.email },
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
      <TableToolbar className="justify-between">
        <Button
          variant="outline"
          disabled={selectedCount === 0 || busy}
          onClick={() => {
            setNotice(null);
            setConfirming(true);
          }}
        >
          <Trash2 aria-hidden />
          Delete selected{selectedCount ? ` (${selectedCount.toLocaleString("en-US")})` : ""}
        </Button>
        <SearchBox label="Search failed addresses" value={t.search} onChange={t.setSearch} />
      </TableToolbar>
      {confirming ? (
        <div
          role="alertdialog"
          aria-label="Confirm delete"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bad-soft px-[18px] py-3 text-[0.9rem]"
        >
          <span>
            Delete {plural(selectedCount, "failed address", "failed addresses")}? They are removed from your Failed list
            for good.
          </span>
          <span className="flex gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()} disabled={busy}>
              Delete
            </Button>
          </span>
        </div>
      ) : null}
      {notice ? (
        <div className="border-b border-line px-[18px] py-2.5">
          <FormMessage kind={notice.kind}>{notice.text}</FormMessage>
        </div>
      ) : null}
      <DataTable
        bare
        label="Failed"
        columns={columns}
        rows={list.data?.items ?? null}
        total={total}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(r) => r.id}
        loading={list.loading && !list.data}
        error={list.error?.message}
        onRetry={list.reload}
        empty={t.params.q ? "No failed addresses match your search." : "No failed addresses."}
      />
    </>
  );
}

function BouncedTab({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<BouncedRow>("/api/removed-emails", t.params);
  const columns: Column<BouncedRow>[] = [
    { key: "email", label: "Address", sort: "email", render: (r) => r.email },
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
        label="Bounced"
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
        empty={t.params.q ? "No bounced addresses match your search." : "No bounced addresses."}
      />
    </>
  );
}
