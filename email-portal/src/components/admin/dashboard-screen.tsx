"use client";

import { useState } from "react";
import { DataTable, type Column } from "@/components/data/data-table";
import { ActivePill, Pill } from "@/components/data/pills";
import { NumberLink, Panel, StatTile } from "@/components/data/panel";
import { TabCount } from "@/components/ui/tabs";
import { useTableState } from "@/components/data/table-state";
import { FormMessage } from "@/components/auth/form-parts";
import { PageBody, PageHeader, SearchBox } from "@/components/shell/page-header";
import { PostingPopup } from "@/components/status/posting-popup";
import { formatDateTime } from "@/lib/format";
import { useList, useResource } from "@/lib/use-list";
import { NumberPopup, type NumberKind } from "./number-popup";
import { UserPopup } from "./user-popup";

interface Dashboard {
  totals: {
    users: number;
    activeUsers: number;
    mailingLists: number;
    addresses: number;
    emailsSent: number;
    peopleReached: number;
    failedAddresses: number;
    postingsWithFailures: number;
    bouncedAddresses: number;
  };
  attention: {
    failedPostings: {
      total: number;
      items: { id: string; subject: string; userName: string; createdAt: string; recipientCount: number }[];
    };
    inactiveUsers: { total: number; items: { id: string; name: string; email: string }[] };
  };
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  listCount: number;
  sentCount: number;
  failedCount: number;
  lastActiveAt: string | null;
}

type Open =
  | { kind: "number"; what: NumberKind; userId?: string; userName?: string }
  | { kind: "user"; id: string }
  | { kind: "email"; id: string }
  | null;

/**
 * Admin – Dashboard (PRD F7, §4.2): totals (each opens the matching list), users at a glance (each user's Mailing
 * lists, Sent and Failed counts open their lists; the row opens the user), Needs attention.
 */
export function DashboardScreen() {
  const dash = useResource<Dashboard>("/api/admin/dashboard");
  const t = useTableState({ sort: "lastActive", order: "desc" });
  const users = useList<UserRow>("/api/admin/users", t.params);
  const [open, setOpen] = useState<Open>(null);
  const d = dash.data;

  const numberButton = (value: number, label: string, onClick: () => void) => (
    <NumberLink value={value} label={label} onClick={onClick} />
  );

  const columns: Column<UserRow>[] = [
    { key: "name", label: "User", sort: "name", render: (u) => <span className="font-semibold">{u.name}</span> },
    { key: "status", label: "Status", sort: "status", render: (u) => <ActivePill active={u.isActive} /> },
    {
      key: "lists",
      label: "Mailing lists",
      sort: "lists",
      className: "text-right",
      render: (u) =>
        numberButton(u.listCount, `${u.listCount.toLocaleString("en-US")} mailing lists of ${u.name}`, () =>
          setOpen({ kind: "number", what: "lists", userId: u.id, userName: u.name }),
        ),
    },
    {
      key: "sent",
      label: "Sent",
      sort: "sent",
      className: "text-right",
      render: (u) =>
        numberButton(u.sentCount, `${u.sentCount.toLocaleString("en-US")} emails sent by ${u.name}`, () =>
          setOpen({ kind: "number", what: "sent", userId: u.id, userName: u.name }),
        ),
    },
    {
      key: "failed",
      label: "Failed addresses",
      sort: "failed",
      className: "text-right",
      render: (u) =>
        numberButton(u.failedCount, `${u.failedCount.toLocaleString("en-US")} failed addresses of ${u.name}`, () =>
          setOpen({ kind: "number", what: "failed", userId: u.id, userName: u.name }),
        ),
    },
    { key: "last", label: "Last active", sort: "lastActive", render: (u) => formatDateTime(u.lastActiveAt) },
  ];

  const fmt = (x: number) => x.toLocaleString("en-US");
  const tiles: [string, number, NumberKind, string][] = d
    ? [
        [
          "Users",
          d.totals.users,
          "users",
          `${fmt(d.totals.activeUsers)} active · ${fmt(d.totals.users - d.totals.activeUsers)} inactive`,
        ],
        ["Mailing lists", d.totals.mailingLists, "lists", `${fmt(d.totals.addresses)} addresses`],
        ["Emails sent", d.totals.emailsSent, "sent", `${fmt(d.totals.peopleReached)} people reached`],
        [
          "Failed addresses",
          d.totals.failedAddresses,
          "failed",
          `in ${fmt(d.totals.postingsWithFailures)} postings · ${fmt(d.attention.failedPostings.total)} reached nobody`,
        ],
        ["Bounced addresses", d.totals.bouncedAddresses, "bounced", "Bounced or don’t exist; kept in their lists"],
      ]
    : [];
  const attentionCount = d ? d.attention.failedPostings.total + d.attention.inactiveUsers.total : null;

  return (
    <PageBody>
      <PageHeader
        title="Dashboard"
        subtitle="Everything happening in the portal, across all users. Click any number to see what’s behind it."
      />
      {dash.error ? <FormMessage kind="error">{dash.error.message}</FormMessage> : null}

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
        {tiles.map(([label, value, what, detail]) => (
          <StatTile
            key={label}
            label={label}
            value={value}
            detail={
              <>
                {detail}
                <span className="sr-only"> — show the list</span>
              </>
            }
            onClick={() => setOpen({ kind: "number", what })}
          />
        ))}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <DataTable
          label="Users at a glance"
          top={
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-[18px] py-3.5">
              <h2 id="glance" className="text-[1.1rem] font-semibold tracking-[-0.01em]">
                Users at a glance
              </h2>
              <SearchBox label="Search users at a glance" value={t.search} onChange={t.setSearch} />
            </div>
          }
          columns={columns}
          rows={users.data?.items ?? null}
          total={users.data?.total ?? 0}
          page={t.page}
          onPage={t.setPage}
          sort={t.sort}
          onSort={t.setSort}
          rowKey={(u) => u.id}
          onRowClick={(u) => setOpen({ kind: "user", id: u.id })}
          rowLabel={(u) => `Open ${u.name}`}
          loading={users.loading && !users.data}
          error={users.error?.message}
          onRetry={users.reload}
          empty="No users yet."
        />

        <Panel title="Needs attention" titleId="attention" aside={<TabCount n={attentionCount} />}>
          <AttentionGroup
            heading="Postings nobody received"
            total={d?.attention.failedPostings.total}
            loaded={Boolean(d)}
          >
            {d?.attention.failedPostings.items.map((p) => (
              <AttentionRow
                key={p.id}
                pill={<Pill tone="bad">Failed</Pill>}
                name={p.subject}
                by={`by ${p.userName} · ${formatDateTime(p.createdAt)}`}
                onOpen={() => setOpen({ kind: "email", id: p.id })}
              />
            ))}
          </AttentionGroup>
          <AttentionGroup heading="Inactive users" total={d?.attention.inactiveUsers.total} loaded={Boolean(d)}>
            {d?.attention.inactiveUsers.items.map((u) => (
              <AttentionRow
                key={u.id}
                pill={<Pill tone="off">Inactive</Pill>}
                name={u.name}
                by={`${u.email} can’t log in`}
                onOpen={() => setOpen({ kind: "user", id: u.id })}
              />
            ))}
          </AttentionGroup>
        </Panel>
      </div>

      {open?.kind === "number" ? (
        <NumberPopup kind={open.what} userId={open.userId} userName={open.userName} onClose={() => setOpen(null)} />
      ) : null}
      {open?.kind === "user" ? (
        <UserPopup
          id={open.id}
          onClose={() => setOpen(null)}
          onChanged={() => {
            dash.reload();
            users.reload();
          }}
        />
      ) : null}
      {open?.kind === "email" ? (
        <PostingPopup id={open.id} base="/api/admin/emails" showSender onClose={() => setOpen(null)} />
      ) : null}
    </PageBody>
  );
}

function AttentionGroup(p: { heading: string; total: number | undefined; loaded: boolean; children: React.ReactNode }) {
  const none = p.loaded && (p.total ?? 0) === 0;
  return (
    <div className="border-b border-line last:border-b-0">
      <h3 className="px-[18px] pt-3 pb-1 text-[0.72rem] font-semibold tracking-[0.08em] text-subtle uppercase">
        {p.heading} ({(p.total ?? 0).toLocaleString("en-US")})
      </h3>
      {none ? <p className="px-[18px] pb-3 text-[0.9rem] text-subtle">None.</p> : null}
      <ul className="flex flex-col">{p.children}</ul>
    </div>
  );
}

/** One "needs attention" item: a pill, the name (opens it), who / when, and Open (prototype .attn). */
function AttentionRow(p: { pill: React.ReactNode; name: string; by: string; onOpen: () => void }) {
  return (
    <li className="flex items-start justify-between gap-2.5 border-t border-line px-[18px] py-[11px] text-[0.9rem] first:border-t-0">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {p.pill}{" "}
        <button
          type="button"
          onClick={p.onOpen}
          className="text-left font-semibold text-ink hover:text-brand hover:underline"
        >
          {p.name}
        </button>{" "}
        <span className="text-subtle">{p.by}</span>
      </span>
      <span aria-hidden className="shrink-0 font-medium text-brand">
        Open
      </span>
    </li>
  );
}
