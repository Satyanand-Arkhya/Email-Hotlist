"use client";

import { useState } from "react";
import { Pencil, Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabCount, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, FormMessage } from "@/components/auth/form-parts";
import { DataTable, TabbedPanel, type Column } from "@/components/data/data-table";
import { StatTile } from "@/components/data/panel";
import { ActivePill, BouncedPill, DeletedPill, Pill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { ListNames, PostingStatusCell, type ListRef } from "@/components/data/posting-cells";
import { useTableState } from "@/components/data/table-state";
import { apiRequest } from "@/lib/api-client";
import { formatDate, formatDateTime } from "@/lib/format";
import type { RecipientCounts } from "@/lib/posting-status";
import { useList, useListTotal, useResource } from "@/lib/use-list";

interface Details {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  totals: { postingsSent: number; peopleReached: number; failed: number; bounced: number; mailingLists: number };
}

/**
 * Admin – User details (PRD F6, §4.2): info, last active, totals, Make Active / Inactive and Edit, and tabs for
 * Emails, Mailing lists, Failed, Bounced and Activity. Everything is shown inside this one popup; nothing in it
 * opens a second popup (Edit replaces the content of this popup).
 */
export function UserPopup({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const details = useResource<Details>(`/api/admin/users/${id}`);
  const [mode, setMode] = useState<"view" | "edit" | "confirm-inactive">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const u = details.data;

  async function setActive(isActive: boolean) {
    setBusy(true);
    setError(null);
    const res = await apiRequest<Details>("PATCH", `/api/admin/users/${id}`, { isActive });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setMode("view");
    details.reload();
    onChanged();
  }

  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={u ? u.name : "User"}
      besideTitle={u ? <ActivePill active={u.isActive} /> : null}
      description={
        u ? (
          <span className="flex flex-col">
            <span className="font-mono text-[0.88rem]">{u.email}</span>
            <span>
              Added {formatDate(u.createdAt)} · Last active {formatDateTime(u.lastActiveAt)}
            </span>
          </span>
        ) : details.error ? undefined : (
          "Loading…"
        )
      }
      actions={
        u && mode !== "edit" ? (
          <>
            {u.isActive ? (
              <Button variant="outline" onClick={() => setMode("confirm-inactive")} disabled={busy}>
                <Power aria-hidden />
                Make Inactive
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setActive(true)} disabled={busy}>
                <Power aria-hidden />
                Make Active
              </Button>
            )}
            <Button variant="outline" onClick={() => setMode("edit")}>
              <Pencil aria-hidden />
              Edit
            </Button>
          </>
        ) : null
      }
    >
      {details.error ? <FormMessage kind="error">{details.error.message}</FormMessage> : null}
      {u ? (
        mode === "edit" ? (
          <EditUser
            user={u}
            onCancel={() => setMode("view")}
            onSaved={() => {
              setMode("view");
              details.reload();
              onChanged();
            }}
          />
        ) : (
          <div className="flex flex-col gap-4">
            {mode === "confirm-inactive" ? (
              <div
                role="alertdialog"
                aria-label="Confirm making inactive"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-[0.9rem]"
              >
                <span>{u.name} won&apos;t be able to sign in, and will be signed out at once. Make them Inactive?</span>
                <span className="flex gap-2">
                  <Button variant="outline" onClick={() => setMode("view")}>
                    Cancel
                  </Button>
                  <Button onClick={() => setActive(false)} disabled={busy}>
                    Make Inactive
                  </Button>
                </span>
              </div>
            ) : null}
            {error ? <FormMessage kind="error">{error}</FormMessage> : null}

            <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(
                [
                  ["Emails sent", u.totals.postingsSent],
                  ["People reached", u.totals.peopleReached],
                  ["Failed", u.totals.failed],
                  ["Bounced", u.totals.bounced],
                  ["Mailing lists", u.totals.mailingLists],
                ] as const
              ).map(([label, value]) => (
                <StatTile key={label} label={label} value={value} />
              ))}
            </section>

            <UserTabs id={id} totals={u.totals} />
          </div>
        )
      ) : null}
    </Popup>
  );
}

function UserTabs({ id, totals }: { id: string; totals: Details["totals"] }) {
  const emails = useListTotal(`/api/admin/users/${id}/emails`);
  const activity = useListTotal(`/api/admin/users/${id}/activity`);
  return (
    <TabbedPanel>
      <Tabs defaultValue="emails" className="min-w-0">
        <TabsList>
          <TabsTrigger value="emails">
            Emails <TabCount n={emails.total} />
          </TabsTrigger>
          <TabsTrigger value="lists">
            Mailing lists <TabCount n={totals.mailingLists} />
          </TabsTrigger>
          <TabsTrigger value="failed">
            Failed <TabCount n={totals.failed} />
          </TabsTrigger>
          <TabsTrigger value="bounced">
            Bounced <TabCount n={totals.bounced} />
          </TabsTrigger>
          <TabsTrigger value="activity">
            Activity <TabCount n={activity.total} />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="emails">
          <EmailsTab id={id} />
        </TabsContent>
        <TabsContent value="lists">
          <ListsTab id={id} />
        </TabsContent>
        <TabsContent value="failed">
          <FailedTab id={id} />
        </TabsContent>
        <TabsContent value="bounced">
          <BouncedTab id={id} />
        </TabsContent>
        <TabsContent value="activity">
          <ActivityTab id={id} />
        </TabsContent>
      </Tabs>
    </TabbedPanel>
  );
}

function EditUser({ user, onCancel, onSaved }: { user: Details; onCancel: () => void; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [isActive, setIsActive] = useState(user.isActive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    const res = await apiRequest("PATCH", `/api/admin/users/${user.id}`, { name, email, isActive });
    setBusy(false);
    if (res.ok) return onSaved();
    if (res.error.fields) setFields(res.error.fields);
    else setError(res.error.message);
  }

  return (
    <form
      method="post"
      onSubmit={onSubmit}
      noValidate
      className="flex max-w-md flex-col gap-4 rounded-xl border border-line bg-surface p-[18px]"
    >
      <h3 className="font-semibold">Edit user</h3>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <Field
        label="Name"
        name="name"
        required
        maxLength={200}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={fields.name}
      />
      <Field
        label="Email"
        name="email"
        type="email"
        required
        maxLength={254}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fields.email}
      />
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          role="switch"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="size-4 accent-brand"
        />
        Active
      </label>
      <p className="-mt-2 text-sm text-subtle">
        An Inactive user can&apos;t sign in and is signed out at once. The password is never shown.
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

interface PostingRow {
  id: string;
  subject: string;
  createdAt: string;
  sendToAll: boolean;
  recipientCount: number;
  counts: RecipientCounts;
  lists: ListRef[];
}

function EmailsTab({ id }: { id: string }) {
  const t = useTableState({ sort: "createdAt", order: "desc" });
  const list = useList<PostingRow>(`/api/admin/users/${id}/emails`, t.params);
  const columns: Column<PostingRow>[] = [
    {
      key: "subject",
      label: "Subject",
      sort: "subject",
      render: (r) => <span className="font-medium">{r.subject}</span>,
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
  return <TabTable label="Emails" columns={columns} t={t} list={list} empty="No emails yet." />;
}

interface ListRow {
  id: string;
  name: string;
  addressCount: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

function ListsTab({ id }: { id: string }) {
  const t = useTableState({ sort: "name", order: "asc" });
  const list = useList<ListRow>(`/api/admin/users/${id}/mailing-lists`, t.params);
  const columns: Column<ListRow>[] = [
    {
      key: "name",
      label: "Category",
      sort: "name",
      render: (r) => (
        <span className="flex items-center gap-2 font-medium">
          {r.name}
          {r.deletedAt ? <DeletedPill /> : null}
        </span>
      ),
    },
    { key: "count", label: "Total emails", sort: "addresses", className: "text-right", render: (r) => r.addressCount },
    { key: "created", label: "Created", sort: "createdAt", render: (r) => formatDate(r.createdAt) },
    {
      key: "changed",
      label: "Last changed",
      sort: "updatedAt",
      render: (r) => formatDateTime(r.deletedAt ?? r.updatedAt),
    },
  ];
  return <TabTable label="Mailing lists" columns={columns} t={t} list={list} empty="No mailing lists yet." />;
}

interface FailedRow {
  id: string;
  email: string;
  reason: string;
  date: string;
  subject: string;
  lists: ListRef[];
}

function FailedTab({ id }: { id: string }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<FailedRow>("/api/admin/emails", { ...t.params, extra: { status: "failed", userId: id } });
  const columns: Column<FailedRow>[] = [
    { key: "email", label: "Email", sort: "email", render: (r) => r.email },
    { key: "lists", label: "Mailing list", render: (r) => <ListNames lists={r.lists} /> },
    { key: "reason", label: "Reason", sort: "reason", render: (r) => r.reason },
    { key: "date", label: "Date", sort: "date", render: (r) => formatDateTime(r.date) },
    { key: "subject", label: "Subject", sort: "subject", render: (r) => r.subject },
  ];
  return <TabTable label="Failed addresses" columns={columns} t={t} list={list} empty="No failed addresses." />;
}

interface BouncedRow {
  id: string;
  email: string;
  reason: "BOUNCED" | "NOT_FOUND";
  date: string;
  subject: string;
  list: ListRef;
}

function BouncedTab({ id }: { id: string }) {
  const t = useTableState({ sort: "date", order: "desc" });
  const list = useList<BouncedRow>("/api/admin/removed-emails", { ...t.params, extra: { userId: id } });
  const columns: Column<BouncedRow>[] = [
    {
      key: "email",
      label: "Email",
      sort: "email",
      render: (r) => (
        <span className="flex items-center gap-2">
          {r.email}
          <BouncedPill />
        </span>
      ),
    },
    { key: "list", label: "Mailing list", render: (r) => <ListNames lists={[r.list]} /> },
    {
      key: "reason",
      label: "Reason",
      sort: "reason",
      render: (r) => (r.reason === "NOT_FOUND" ? "Does not exist" : "Bounced"),
    },
    { key: "date", label: "Date", sort: "date", render: (r) => formatDateTime(r.date) },
    { key: "subject", label: "Subject", sort: "subject", render: (r) => r.subject },
  ];
  return <TabTable label="Bounced addresses" columns={columns} t={t} list={list} empty="No bounced addresses." />;
}

interface ActivityRow {
  id: string;
  action: string;
  details: string;
  at: string;
  actor: { id: string; name: string } | null;
}

const ACTION_LABELS: Record<string, [string, "good" | "bad" | "warn" | "off" | "info"]> = {
  LOGIN: ["Logged in", "off"],
  LOGOUT: ["Logged out", "off"],
  LOGIN_CODE_SENT: ["Sign-in code emailed", "info"],
  PASSWORD_RESET_SENT: ["Reset link emailed", "info"],
  PASSWORD_SET: ["Set password", "off"],
  LOGIN_SENT: ["Login details emailed", "info"],
  LIST_CREATED: ["Created mailing list", "good"],
  LIST_RENAMED: ["Renamed mailing list", "off"],
  LIST_DELETED: ["Deleted mailing list", "bad"],
  ADDRESSES_ADDED: ["Added addresses", "good"],
  ADDRESS_REMOVED: ["Removed address", "off"],
  EMAIL_SENT: ["Sent email", "info"],
  FAILED_DELETED: ["Deleted failed addresses", "bad"],
  AUTO_BOUNCED: ["Marked bounced", "warn"],
  USER_ADDED: ["Added user", "off"],
  USER_UPDATED: ["Edited user", "off"],
  USER_STATUS: ["Changed status", "warn"],
};

function ActivityTab({ id }: { id: string }) {
  const t = useTableState({ sort: "createdAt", order: "desc" });
  const list = useList<ActivityRow>(`/api/admin/users/${id}/activity`, t.params);
  const columns: Column<ActivityRow>[] = [
    { key: "when", label: "When", sort: "createdAt", render: (r) => formatDateTime(r.at) },
    { key: "who", label: "Who", render: (r) => r.actor?.name ?? "System" },
    {
      key: "what",
      label: "What",
      sort: "action",
      render: (r) => {
        const [label, tone] = ACTION_LABELS[r.action] ?? [r.action, "off" as const];
        return <Pill tone={tone}>{label}</Pill>;
      },
    },
    { key: "details", label: "Details", className: "min-w-64 whitespace-normal", render: (r) => r.details },
  ];
  return <TabTable label="Activity" columns={columns} t={t} list={list} empty="No activity yet." />;
}

function TabTable<T extends { id: string }>({
  label,
  columns,
  t,
  list,
  empty,
}: {
  label: string;
  columns: Column<T>[];
  t: ReturnType<typeof useTableState>;
  list: ReturnType<typeof useList<T>>;
  empty: string;
}) {
  return (
    <DataTable
      bare
      label={label}
      columns={columns}
      rows={list.data?.items ?? null}
      total={list.data?.total ?? 0}
      page={t.page}
      onPage={t.setPage}
      sort={t.sort}
      onSort={t.setSort}
      rowKey={(r) => r.id}
      loading={list.loading}
      error={list.error?.message}
      onRetry={list.reload}
      empty={empty}
    />
  );
}
