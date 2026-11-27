"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/auth/form-parts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Eyebrow, Panel } from "@/components/data/panel";
import { apiRequest, postJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { MessageEditor } from "./editor";

export interface PickerList {
  id: string;
  name: string;
  addressCount: number;
}

/**
 * User – Posting (PRD F14, §4.2): one form, no tabs. Read-only: From name (the user), From email ID (the portal's
 * sending address) and Replies go to (the user's own address); pick one, several or All mailing lists; subject; formatted message; number of people it will go to;
 * Post. After posting, Status opens with the new posting's progress.
 */
export function PostingForm({
  fromEmail,
  fromName,
  replyTo,
  testMode,
  lists,
  preselected,
}: {
  fromEmail: string;
  fromName: string;
  replyTo: string;
  /** Test sending (SEND_TEST_*): who may receive postings and how many per posting. */
  testMode: { allowlist: string | null; maxRecipients: number | null } | null;
  lists: PickerList[];
  preselected: string | null;
}) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(preselected ? [preselected] : []));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const query = useMemo(
    () => (all ? "all=true" : chosen.size ? `listIds=${[...chosen].join(",")}` : ""),
    [all, chosen],
  );

  // Live "will go to N people" (duplicates across lists counted once).
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void apiRequest<{ count: number }>("GET", `/api/emails/recipient-count?${query}`).then((r) => {
        if (!cancelled) setCount(r.ok ? r.data.count : null);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  function toggle(id: string, on: boolean) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    const res = await postJson<{ id: string }>("/api/emails", {
      subject,
      body,
      ...(all ? { sendToAll: true } : { mailingListIds: [...chosen] }),
    });
    if (res.ok) {
      router.push(`/status?tab=sent&posting=${res.data.id}`);
      return;
    }
    setBusy(false);
    if (res.error.fields) setFields(res.error.fields);
    else setError(res.error.message);
  }

  const shownCount = query ? count : null;

  const chosenCount = all ? lists.length : chosen.size;

  return (
    <PageBody>
      <PageHeader
        title="Posting"
        subtitle="Pick one, several, or all mailing lists. Each person gets their own copy. Follow how it went on the Status page."
      />
      {testMode ? (
        <p role="note" className="rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-[0.9rem] text-warn">
          <strong>Test mode.</strong> {testMode.allowlist ? <>Postings can only go to: {testMode.allowlist}. </> : null}
          {testMode.maxRecipients ? <>At most {testMode.maxRecipients} people per posting.</> : null}
        </p>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <form
        method="post"
        onSubmit={onSubmit}
        noValidate
        className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        {/* Left: who it's from, subject and message */}
        <Panel padded as="div">
          <div className="grid gap-3 sm:grid-cols-3">
            <ReadOnly label="From name" value={fromName} />
            <ReadOnly label="From email ID" value={fromEmail} />
            <ReadOnly label="Replies go to" value={replyTo} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="subject" className="text-[0.9rem] font-semibold">
              Subject
            </Label>
            <Input
              id="subject"
              name="subject"
              maxLength={200}
              placeholder="e.g. Hiring: Senior Java Developers"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-invalid={fields.subject ? true : undefined}
              aria-describedby={fields.subject ? "subject-error" : undefined}
            />
            {fields.subject ? (
              <p id="subject-error" className="text-[0.84rem] font-medium text-bad">
                {fields.subject}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[0.9rem] font-semibold">Message</span>
            <MessageEditor
              onChange={setBody}
              invalid={!!fields.body}
              describedBy={fields.body ? "body-error" : undefined}
            />
            {fields.body ? (
              <p id="body-error" className="text-[0.84rem] font-medium text-bad">
                {fields.body}
              </p>
            ) : null}
          </div>
        </Panel>

        <div className="flex min-w-0 flex-col gap-5">
          {/* Right: the mailing lists to send to */}
          <fieldset
            className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface"
            aria-describedby={fields.mailingLists ? "lists-error" : undefined}
          >
            <legend className="sr-only">Send to</legend>
            <div className="flex items-center justify-between gap-3 border-b border-line px-[18px] py-3.5" aria-hidden>
              <span className="text-[1.1rem] font-semibold tracking-[-0.01em]">Send to</span>
              <span className="text-[0.84rem] text-subtle">{plural(chosenCount, "mailing list", "mailing lists")}</span>
            </div>
            {lists.length === 0 ? (
              <p className="px-[18px] py-4 text-[0.9rem] text-subtle">
                You don&apos;t have any mailing lists yet.{" "}
                <Link href="/lists" className="font-semibold text-brand underline">
                  Create one
                </Link>{" "}
                first.
              </p>
            ) : (
              <ul className="flex max-h-[360px] flex-col overflow-y-auto">
                <li>
                  <label className="flex cursor-pointer items-center gap-2.5 border-b border-line bg-sunk px-[18px] py-2.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={all}
                      onChange={(e) => setAll(e.target.checked)}
                      className="size-4 accent-brand"
                    />
                    All mailing lists ({lists.length})
                  </label>
                </li>
                {lists.map((l) => (
                  <li key={l.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 border-b border-line px-[18px] py-2.5 last:border-b-0 hover:bg-sunk">
                      <input
                        type="checkbox"
                        checked={all || chosen.has(l.id)}
                        disabled={all}
                        onChange={(e) => toggle(l.id, e.target.checked)}
                        className="size-4 accent-brand"
                      />
                      <span className="truncate">{l.name}</span>
                      <span className="ml-auto text-[0.86rem] text-subtle tabular-nums">
                        {l.addressCount.toLocaleString("en-US")}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {fields.mailingLists ? (
              <p id="lists-error" className="border-t border-line px-[18px] py-2.5 text-[0.84rem] font-medium text-bad">
                {fields.mailingLists}
              </p>
            ) : null}
          </fieldset>

          {/* Right: how many people, then Post */}
          <Panel padded as="div">
            <Eyebrow>This posting will go to</Eyebrow>
            <div className="flex items-baseline gap-2" aria-hidden>
              <b className="text-[2.2rem] leading-none font-semibold tracking-[-0.03em] text-brand tabular-nums">
                {!query ? "0" : shownCount === null ? "–" : shownCount.toLocaleString("en-US")}
              </b>
              <span className="text-subtle">{query && shownCount === 1 ? "person" : "people"}</span>
            </div>
            <p className="text-[0.9rem] text-ink" aria-live="polite">
              {!query
                ? "Pick at least one mailing list."
                : shownCount === null
                  ? "Counting people…"
                  : `This will go to ${plural(shownCount, "person", "people")}. Each gets their own copy; no one sees the other addresses.`}
            </p>
            <ul className="flex list-disc flex-col gap-1.5 pl-[18px] text-[0.86rem] text-subtle">
              <li>Recipients can&apos;t see each other&apos;s addresses.</li>
              <li>Addresses that bounce stay in their mailing list, marked Bounced.</li>
            </ul>
            <Button type="submit" disabled={busy || lists.length === 0} aria-busy={busy} size="lg" className="w-full">
              <Send aria-hidden />
              {busy ? "Posting…" : "Post"}
            </Button>
          </Panel>
        </div>
      </form>
    </PageBody>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  const id = `ro-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-[0.9rem] font-semibold">
        {label}
      </Label>
      <Input id={id} value={value} readOnly aria-readonly="true" className="cursor-default" />
    </div>
  );
}
