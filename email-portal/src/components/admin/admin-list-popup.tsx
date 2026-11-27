"use client";

import { TabCount, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormMessage } from "@/components/auth/form-parts";
import { DataTable, TabbedPanel, TableToolbar, type Column } from "@/components/data/data-table";
import { BouncedPill, DeletedPill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { PostingStatusCell } from "@/components/data/posting-cells";
import { useTableState } from "@/components/data/table-state";
import { SearchBox } from "@/components/shell/page-header";
import { formatDate, formatDateTime, plural } from "@/lib/format";
import type { RecipientCounts } from "@/lib/posting-status";
import { useList, useListTotal, useResource } from "@/lib/use-list";

interface Detail {
  id: string;
  name: string;
  owner: { id: string; name: string; email: string };
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  addressCount: number;
  bouncedCount: number;
  removedCount: number;
}

interface AddressRow {
  id: string;
  email: string;
  name: string | null;
  bouncedAt: string | null;
  addedAt: string;
  removedAt: string | null;
}

interface EmailRow {
  id: string;
  subject: string;
  createdAt: string;
  recipientCount: number;
  counts: RecipientCounts;
}

/**
 * Admin – Mailing list details (PRD F8, §4.2): view only — owner, a Deleted label and note if the owner deleted it,
 * addresses (with filter; bounced ones keep a Bounced label), emails sent to this list, and addresses the owner
 * removed, with dates. Nothing inside opens another popup.
 */
export function AdminListPopup({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useResource<Detail>(`/api/admin/mailing-lists/${id}`);
  const d = detail.data;
  const emails = useListTotal(`/api/admin/mailing-lists/${id}/emails`);
  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={d ? d.name : "Mailing list"}
      description={
        d
          ? `Owner: ${d.owner.name} (${d.owner.email}) · created ${formatDate(d.createdAt)} · view only`
          : detail.error
            ? undefined
            : "Loading…"
      }
    >
      {detail.error ? <FormMessage kind="error">{detail.error.message}</FormMessage> : null}
      {d ? (
        <div className="flex flex-col gap-4">
          {d.deletedAt ? (
            <div
              role="note"
              className="flex items-center gap-2 rounded-lg border border-bad/30 bg-bad-soft px-4 py-3 text-[0.9rem]"
            >
              <DeletedPill />
              Deleted by {d.deletedBy ?? "the owner"} on {formatDateTime(d.deletedAt)}. Kept on record; it can&apos;t be
              sent to.
            </div>
          ) : null}
          <TabbedPanel>
            <Tabs defaultValue="addresses" className="min-w-0">
              <TabsList>
                <TabsTrigger value="addresses">
                  Addresses <TabCount n={d.addressCount} />
                </TabsTrigger>
                <TabsTrigger value="emails">
                  Emails sent <TabCount n={emails.total} />
                </TabsTrigger>
                <TabsTrigger value="removed">
                  Removed <TabCount n={d.removedCount} />
                </TabsTrigger>
              </TabsList>
              <TabsContent value="addresses">
                <Addresses id={id} removed={false} />
              </TabsContent>
              <TabsContent value="emails">
                <EmailsToList id={id} />
              </TabsContent>
              <TabsContent value="removed">
                <Addresses id={id} removed />
              </TabsContent>
            </Tabs>
          </TabbedPanel>
        </div>
      ) : null}
    </Popup>
  );
}

function Addresses({ id, removed }: { id: string; removed: boolean }) {
  const t = useTableState(removed ? { sort: "removedAt", order: "desc" } : { sort: "email", order: "asc" });
  const list = useList<AddressRow>(`/api/admin/mailing-lists/${id}/${removed ? "removed" : "addresses"}`, t.params);
  const columns: Column<AddressRow>[] = [
    {
      key: "email",
      label: "Email",
      sort: "email",
      render: (a) => (
        <span className="flex items-center gap-2 font-mono text-[0.88rem]">
          {a.email}
          {a.bouncedAt ? <BouncedPill /> : null}
        </span>
      ),
    },
    { key: "name", label: "Name", sort: "name", render: (a) => a.name ?? "—" },
    { key: "added", label: "Added", sort: "addedAt", render: (a) => formatDate(a.addedAt) },
    ...(removed
      ? [
          {
            key: "removed",
            label: "Removed",
            sort: "removedAt",
            render: (a: AddressRow) => formatDateTime(a.removedAt),
          },
        ]
      : []),
  ];
  return (
    <>
      <TableToolbar>
        <SearchBox
          label={removed ? "Filter removed addresses" : "Filter addresses"}
          value={t.search}
          onChange={t.setSearch}
        />
      </TableToolbar>
      <DataTable
        bare
        label={removed ? "Removed addresses" : "Addresses"}
        columns={columns}
        rows={list.data?.items ?? null}
        total={list.data?.total ?? 0}
        page={t.page}
        onPage={t.setPage}
        sort={t.sort}
        onSort={t.setSort}
        rowKey={(a) => a.id}
        loading={list.loading && !list.data}
        error={list.error?.message}
        onRetry={list.reload}
        empty={removed ? "The owner hasn't removed any addresses." : "No addresses."}
      />
    </>
  );
}

function EmailsToList({ id }: { id: string }) {
  const t = useTableState({ sort: "createdAt", order: "desc" });
  const list = useList<EmailRow>(`/api/admin/mailing-lists/${id}/emails`, t.params);
  const columns: Column<EmailRow>[] = [
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (e) => <span className="font-semibold">{e.subject}</span>,
    },
    { key: "date", label: "Date and time", sort: "createdAt", render: (e) => formatDateTime(e.createdAt) },
    {
      key: "people",
      label: "People",
      className: "text-right",
      render: (e) => plural(e.recipientCount, "person", "people"),
    },
    {
      key: "status",
      label: "Status",
      sort: "status",
      render: (e) => <PostingStatusCell counts={e.counts} recipientCount={e.recipientCount} />,
    },
  ];
  return (
    <DataTable
      bare
      label="Emails sent to this list"
      columns={columns}
      rows={list.data?.items ?? null}
      total={list.data?.total ?? 0}
      page={t.page}
      onPage={t.setPage}
      sort={t.sort}
      onSort={t.setSort}
      rowKey={(e) => e.id}
      loading={list.loading && !list.data}
      error={list.error?.message}
      onRetry={list.reload}
      empty="No emails sent to this list."
    />
  );
}
