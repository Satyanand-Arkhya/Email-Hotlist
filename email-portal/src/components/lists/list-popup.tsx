"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { PenLine, Pencil, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/auth/form-parts";
import { DataTable, type Column } from "@/components/data/data-table";
import { BouncedPill } from "@/components/data/pills";
import { Popup } from "@/components/data/popup";
import { useTableState } from "@/components/data/table-state";
import { SearchBox } from "@/components/shell/page-header";
import { typedPreview } from "@/lib/address-parser";
import { apiRequest, postJson } from "@/lib/api-client";
import { formatDate, formatDateTime, plural } from "@/lib/format";
import { useList, useResource } from "@/lib/use-list";

interface Summary {
  id: string;
  name: string;
  addressCount: number;
  bouncedCount: number;
  updatedAt: string;
}

interface AddressRow {
  id: string;
  email: string;
  name: string | null;
  bouncedAt: string | null;
  bounceReason: "BOUNCED" | "NOT_FOUND" | null;
  addedAt: string;
}

interface AddResult {
  added: number;
  invalidCount: number;
  repeatedCount: number;
  invalid: string[];
  repeated: string[];
  tidied: string[];
}

/** Largest file the browser will send (the server checks again with its own setting). */
const MAX_FILE_MB = 20;

/**
 * User – Mailing list details (PRD §4.2): addresses with filter (bounced ones keep a Bounced label until removed);
 * add by typing / pasting (live count) or by file; what was tidied, repeated or skipped; remove an address; rename;
 * delete after confirmation; New posting (opens Posting with this list picked).
 */
export function ListPopup({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const summary = useResource<Summary>(`/api/mailing-lists/${id}`);
  const t = useTableState({ sort: "email", order: "asc" });
  const addresses = useList<AddressRow>(`/api/mailing-lists/${id}/emails`, t.params);
  const [mode, setMode] = useState<"view" | "rename" | "confirm-delete">("view");
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const s = summary.data;

  function refresh() {
    summary.reload();
    addresses.reload();
    onChanged();
  }

  async function remove(row: AddressRow) {
    const res = await apiRequest("DELETE", `/api/mailing-lists/${id}/emails/${row.id}`);
    if (res.ok) {
      setNotice({ kind: "info", text: `Removed ${row.email}.` });
      refresh();
    } else setNotice({ kind: "error", text: res.error.message });
  }

  async function deleteList() {
    const res = await apiRequest("DELETE", `/api/mailing-lists/${id}`);
    if (res.ok) {
      onChanged();
      onClose();
    } else setNotice({ kind: "error", text: res.error.message });
  }

  const columns: Column<AddressRow>[] = [
    {
      key: "email",
      label: "Email",
      sort: "email",
      render: (a) => (
        <span className="flex items-center gap-2 font-mono text-[0.88rem]">
          {a.email}
          {a.bouncedAt ? (
            <span
              title={`${a.bounceReason === "NOT_FOUND" ? "Does not exist" : "Bounced"} · ${formatDateTime(a.bouncedAt)}`}
            >
              <BouncedPill />
            </span>
          ) : null}
        </span>
      ),
    },
    { key: "name", label: "Name", sort: "name", render: (a) => a.name ?? "—" },
    { key: "added", label: "Added", sort: "addedAt", render: (a) => formatDate(a.addedAt) },
    {
      key: "remove",
      label: "",
      className: "w-10 text-right",
      render: (a) => (
        <button
          type="button"
          onClick={() => void remove(a)}
          aria-label={`Remove ${a.email}`}
          title="Remove from this list"
          className="rounded-md px-2 py-1 text-subtle hover:bg-bad-soft hover:text-bad"
        >
          <X className="size-4" aria-hidden />
        </button>
      ),
    },
  ];

  return (
    <Popup
      open
      onClose={onClose}
      wide
      title={s ? s.name : "Mailing list"}
      description={
        s
          ? `${plural(s.addressCount, "address", "addresses")} · last changed ${formatDateTime(s.updatedAt)}`
          : summary.error
            ? undefined
            : "Loading…"
      }
      actions={
        s ? (
          <>
            <Button variant="outline" onClick={() => setMode("rename")}>
              <Pencil aria-hidden />
              Rename
            </Button>
            <Button variant="destructive" onClick={() => setMode("confirm-delete")}>
              <Trash2 aria-hidden />
              Delete
            </Button>
            <Button asChild>
              <Link href={`/posting?list=${s.id}`}>
                <PenLine aria-hidden />
                New posting
              </Link>
            </Button>
          </>
        ) : null
      }
    >
      {summary.error ? <FormMessage kind="error">{summary.error.message}</FormMessage> : null}
      {s ? (
        <div className="flex flex-col gap-4">
          {mode === "rename" ? (
            <RenameForm
              id={id}
              current={s.name}
              onDone={(changed) => {
                setMode("view");
                if (changed) refresh();
              }}
            />
          ) : null}
          {mode === "confirm-delete" ? (
            <div
              role="alertdialog"
              aria-label="Confirm delete"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bad/30 bg-bad-soft px-4 py-3 text-[0.9rem]"
            >
              <span>Delete &quot;{s.name}&quot;? It disappears from your lists and can&apos;t be sent to.</span>
              <span className="flex gap-2">
                <Button variant="outline" onClick={() => setMode("view")}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => void deleteList()}>
                  Delete mailing list
                </Button>
              </span>
            </div>
          ) : null}
          {notice ? <FormMessage kind={notice.kind}>{notice.text}</FormMessage> : null}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section aria-label="Addresses" className="min-w-0">
              <DataTable
                label="Addresses"
                top={
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-[18px] py-3">
                    <h3 className="text-[1.1rem] font-semibold tracking-[-0.01em]">Addresses</h3>
                    <SearchBox label="Filter addresses" value={t.search} onChange={t.setSearch} />
                  </div>
                }
                columns={columns}
                rows={addresses.data?.items ?? null}
                total={addresses.data?.total ?? 0}
                page={t.page}
                onPage={t.setPage}
                sort={t.sort}
                onSort={t.setSort}
                rowKey={(a) => a.id}
                loading={addresses.loading}
                error={addresses.error?.message}
                onRetry={addresses.reload}
                empty={t.params.q ? "No addresses match the filter." : "No addresses yet. Add some on the right."}
              />
            </section>

            <AddAddresses
              id={id}
              onAdded={(r) => {
                setNotice(null);
                if (r.added) refresh();
              }}
            />
          </div>
        </div>
      ) : null}
    </Popup>
  );
}

function RenameForm({ id, current, onDone }: { id: string; current: string; onDone: (changed: boolean) => void }) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [field, setField] = useState<string | undefined>();
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await apiRequest("PATCH", `/api/mailing-lists/${id}`, { categoryName: name });
    setBusy(false);
    if (res.ok) return onDone(true);
    setField(res.error.fields?.categoryName ?? res.error.message);
  }
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      noValidate
      className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface p-[18px]"
    >
      <div className="min-w-60 flex-1">
        <Field
          label="New name"
          name="categoryName"
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={field}
          autoFocus
        />
      </div>
      <Button type="button" variant="outline" onClick={() => onDone(false)}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy}>
        Save name
      </Button>
    </form>
  );
}

function AddAddresses({ id, onAdded }: { id: string; onAdded: (r: AddResult) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AddResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function send(body: { format: "text" | "csv"; content: string; fileName?: string }) {
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await postJson<AddResult>(`/api/mailing-lists/${id}/emails`, body);
    setBusy(false);
    if (res.ok) {
      setResult(res.data);
      if (body.format === "text") setText("");
      onAdded(res.data);
    } else {
      setError(res.error.fields?.content ?? res.error.fields?.fileName ?? res.error.message);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setError("Upload a CSV or text file.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`That file is more than ${MAX_FILE_MB} MB. Split it into smaller files and add them one by one.`);
      return;
    }
    let content: string;
    try {
      content = await file.text();
    } catch {
      setError("Couldn't read that file. Save it as CSV and try again.");
      return;
    }
    await send({ format: "csv", content, fileName: file.name });
  }

  return (
    <section
      aria-labelledby={`add-${id}-title`}
      className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div className="border-b border-line px-[18px] py-3.5">
        <h3 id={`add-${id}-title`} className="text-[1.1rem] font-semibold tracking-[-0.01em]">
          Add addresses
        </h3>
      </div>
      <div className="flex flex-col gap-3 p-[18px]">
        <label htmlFor={`add-${id}`} className="text-[0.9rem] font-semibold">
          Type or paste addresses
        </label>
        <textarea
          id={`add-${id}`}
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"kira.bell@devmail.test\nOmar Haddad <omar@stackhire.test>, arjun@devmail.test; …"}
          aria-describedby={`add-${id}-count`}
          className="min-h-[120px] w-full rounded-lg border border-line bg-surface px-3 py-2.5 font-mono text-[0.88rem] leading-normal outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft"
        />
        <p id={`add-${id}-count`} className="text-[0.84rem] text-subtle" aria-live="polite">
          {typedPreview(text)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => void send({ format: "text", content: text })}
            disabled={busy || text.trim() === ""}
            className="w-full"
          >
            {busy ? "Adding…" : "Add addresses"}
          </Button>
          <span className="w-full text-center text-[0.84rem] text-subtle">or</span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => void onFile(e)}
            aria-label="Upload a CSV or text file"
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Upload aria-hidden />
            Upload a file
          </Button>
          <span className="text-[0.84rem] text-subtle">CSV or text, up to {MAX_FILE_MB} MB</span>
        </div>
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        {result ? <AddSummary r={result} /> : null}
        <p className="text-[0.84rem] text-subtle">
          Addresses are tidied to lower case without spaces or brackets. Wrong or repeated ones are skipped and listed
          here.
        </p>
      </div>
    </section>
  );
}

function AddSummary({ r }: { r: AddResult }) {
  return (
    <div role="status" className="flex flex-col gap-1 rounded-lg bg-sunk p-3 text-[0.88rem]">
      <p className="font-semibold">
        Added {plural(r.added, "address", "addresses")}
        {r.repeatedCount ? ` · ${r.repeatedCount.toLocaleString("en-US")} already there or repeated` : ""}
        {r.invalidCount ? ` · ${r.invalidCount.toLocaleString("en-US")} can't be read` : ""}.
      </p>
      {r.tidied.length ? <Details title={`Tidied (${r.tidied.length})`} items={r.tidied} /> : null}
      {r.repeated.length ? (
        <Details title={`Skipped — already there or repeated (${r.repeatedCount})`} items={r.repeated} />
      ) : null}
      {r.invalid.length ? <Details title={`Skipped — can't be read (${r.invalidCount})`} items={r.invalid} /> : null}
    </div>
  );
}

function Details({ title, items }: { title: string; items: string[] }) {
  return (
    <details>
      <summary className="cursor-pointer text-brand">{title}</summary>
      <ul className="mt-1 max-h-40 overflow-y-auto pl-4 font-mono text-xs">
        {items.map((x, i) => (
          <li key={i} className="list-disc">
            {x}
          </li>
        ))}
      </ul>
    </details>
  );
}
