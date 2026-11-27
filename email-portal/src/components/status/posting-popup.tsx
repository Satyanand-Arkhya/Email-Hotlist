"use client";

import { useEffect, useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data/data-table";
import { Pill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { type ListRef } from "@/components/data/posting-cells";
import { Panel } from "@/components/data/panel";
import { SearchBox } from "@/components/shell/page-header";
import { useTableState } from "@/components/data/table-state";
import { FormMessage } from "@/components/auth/form-parts";
import { formatDateTime, plural } from "@/lib/format";
import { postingStatus, reachedSummary, type PostingStatus, type RecipientCounts } from "@/lib/posting-status";
import { sanitizeForDisplay } from "@/lib/safe-html";
import { useList, useResource } from "@/lib/use-list";
import { cn } from "@/lib/utils";

interface Detail {
  id: string;
  subject: string;
  body: string;
  createdAt: string;
  sendToAll: boolean;
  recipientCount: number;
  user: { id: string; name: string; email: string };
  counts: RecipientCounts;
  status: PostingStatus;
  lists: ListRef[];
}

type RStatus = "PENDING" | "SENT" | "FAILED" | "BOUNCED";

interface RecipientRow {
  id: string;
  email: string;
  status: RStatus;
  error: string | null;
  sentAt: string | null;
  updatedAt: string;
}

const R_PILL: Record<RStatus, [string, "good" | "bad" | "warn" | "off"]> = {
  SENT: ["Delivered", "good"],
  BOUNCED: ["Bounced", "warn"],
  FAILED: ["Failed", "bad"],
  PENDING: ["Waiting", "off"],
};

/**
 * Email details popup (PRD F15, §4.2 User/Admin – Email details): subject, status and date; counts (recipients,
 * delivered, bounced, failed, waiting — clicking one shows only those recipients); the formatted message; the
 * mailing lists it went to (plain text); each recipient with status and error. While it is still sending, the
 * popup updates itself. `base` is /api/emails (the owner) or /api/admin/emails (the Admin, who also sees the sender).
 */
export function PostingPopup({
  id,
  base,
  showSender = false,
  onClose,
}: {
  id: string;
  base: string;
  showSender?: boolean;
  onClose: () => void;
}) {
  const detail = useResource<Detail>(`${base}/${id}`);
  const [filter, setFilter] = useState<RStatus | undefined>(undefined);
  const t = useTableState({ sort: "email", order: "asc" });
  const recipients = useList<RecipientRow>(`${base}/${id}/recipients`, { ...t.params, extra: { status: filter } });
  const d = detail.data;
  const { reload: reloadDetail } = detail;
  const { reload: reloadRecipients } = recipients;

  // Progress: refresh every 2 seconds while the posting is still sending.
  const sending = d?.status === "sending";
  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(() => {
      reloadDetail();
      reloadRecipients();
    }, 2000);
    return () => clearInterval(timer);
  }, [sending, reloadDetail, reloadRecipients]);

  // Cleaned again right before it is shown (PRD §5.3), with the same policy as the server.
  const safeBody = useMemo(() => (d ? sanitizeForDisplay(d.body) : ""), [d]);

  const columns: Column<RecipientRow>[] = [
    {
      key: "email",
      label: "Address",
      sort: "email",
      render: (r) => <span className="font-mono text-[0.88rem]">{r.email}</span>,
    },
    {
      key: "status",
      label: "Status",
      sort: "status",
      render: (r) => <Pill tone={R_PILL[r.status][1]}>{R_PILL[r.status][0]}</Pill>,
    },
    { key: "error", label: "Note", className: "min-w-48 whitespace-normal", render: (r) => r.error ?? "—" },
    // When the receiving server accepted it (a bounce can still follow, so this is not "delivered").
    { key: "when", label: "Sent at", sort: "sentAt", render: (r) => (r.sentAt ? formatDateTime(r.sentAt) : "—") },
  ];

  const chips: [string, RStatus | undefined, number][] = d
    ? [
        ["Recipients", undefined, d.counts.pending + d.counts.sent + d.counts.failed + d.counts.bounced],
        ["Delivered", "SENT", d.counts.sent],
        ["Bounced", "BOUNCED", d.counts.bounced],
        ["Failed", "FAILED", d.counts.failed],
        ["Waiting", "PENDING", d.counts.pending],
      ]
    : [];

  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={d ? d.subject : "Email"}
      besideTitle={d ? <StatusPill counts={d.counts} /> : null}
      description={
        d ? (
          <span className="flex flex-col">
            <span>
              {showSender ? `From ${d.user.name} <${d.user.email}> · ` : ""}Sent {formatDateTime(d.createdAt)} · to{" "}
              {plural(d.recipientCount, "person", "people")}
            </span>
            <span>
              {reachedSummary(d.counts, d.recipientCount)}
              {sending ? " · updating while it sends…" : ""}
            </span>
          </span>
        ) : detail.error ? undefined : (
          "Loading…"
        )
      }
    >
      {detail.error ? <FormMessage kind="error">{detail.error.message}</FormMessage> : null}
      {d ? (
        <div className="flex flex-col gap-4">
          <div
            role="group"
            aria-label="Show recipients"
            className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]"
          >
            {chips.map(([label, status, n]) => {
              const active = filter === status;
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(status);
                    t.setPage(1);
                  }}
                  className={cn(
                    "flex min-w-0 flex-col items-start rounded-xl border border-line bg-surface px-4 py-3.5 text-left hover:border-brand",
                    // Visual hint only (CSS text), so the button's text stays "label + number".
                    "after:mt-1 after:block after:text-[0.74rem] after:text-subtle",
                    active
                      ? "border-brand shadow-[0_0_0_2px_var(--p-accent-soft)] after:content-['Showing_only_these']"
                      : status
                        ? "after:content-['Click_to_show_only_these']"
                        : "after:content-['Click_to_show_all']",
                  )}
                >
                  <span className="text-[0.72rem] font-semibold tracking-[0.08em] text-subtle uppercase">{label}</span>
                  <span className="mt-1 text-[1.6rem] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
                    {n.toLocaleString("en-US")}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="Message" titleId={`msg-${id}`} padded>
              <div
                className="rich-text text-[0.95rem] leading-relaxed [overflow-wrap:anywhere]"
                // The message was cleaned on the server when saved and again just above (DOMPurify); see PRD §5.3.
                // eslint-disable-next-line react/no-danger
                dangerouslySetInnerHTML={{ __html: safeBody }}
              />
            </Panel>
            <Panel
              title="Sent to"
              titleId={`lists-${id}`}
              aria-label="Mailing lists"
              aside={
                <span className="text-[0.84rem] text-subtle">
                  {d.sendToAll ? "All mailing lists" : plural(d.lists.length, "mailing list", "mailing lists")}
                </span>
              }
            >
              <ul className="flex flex-col">
                {d.lists.map((l) => (
                  <li key={l.id} className="border-b border-line px-[18px] py-2.5 text-[0.92rem] last:border-b-0">
                    {l.name}
                    {l.deleted ? <span className="text-subtle"> (deleted)</span> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <DataTable
            label="Recipients"
            top={
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-[18px] py-3">
                <h3 className="text-[1.1rem] font-semibold tracking-[-0.01em]">Recipients</h3>
                <SearchBox label="Filter recipients" value={t.search} onChange={t.setSearch} />
              </div>
            }
            columns={columns}
            rows={recipients.data?.items ?? null}
            total={recipients.data?.total ?? 0}
            page={t.page}
            onPage={t.setPage}
            sort={t.sort}
            onSort={t.setSort}
            rowKey={(r) => r.id}
            loading={recipients.loading && !recipients.data}
            error={recipients.error?.message}
            onRetry={recipients.reload}
            empty={filter ? "No recipients with this status." : "No recipients."}
          />
        </div>
      ) : null}
    </Popup>
  );
}

function StatusPill({ counts }: { counts: RecipientCounts }) {
  const st = postingStatus(counts);
  return st === "sent" ? (
    <Pill tone="good">Sent</Pill>
  ) : st === "sending" ? (
    <Pill tone="info">Sending</Pill>
  ) : (
    <Pill tone="bad">Failed</Pill>
  );
}
