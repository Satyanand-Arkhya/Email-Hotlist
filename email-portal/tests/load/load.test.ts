import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { GET as listGet, POST as listCreate } from "@/app/api/mailing-lists/route";
import { GET as addrGet, POST as addrPost } from "@/app/api/mailing-lists/[id]/emails/route";
import { GET as countGet } from "@/app/api/emails/recipient-count/route";
import { GET as statusGet, POST as postEmail } from "@/app/api/emails/route";
import { GET as postingGet } from "@/app/api/emails/[id]/route";
import { GET as recipientsGet } from "@/app/api/emails/[id]/recipients/route";
import { GET as dashboardGet } from "@/app/api/admin/dashboard/route";
import { GET as adminEmailsGet } from "@/app/api/admin/emails/route";
import { GET as adminListsGet } from "@/app/api/admin/mailing-lists/route";
import { GET as usersGet } from "@/app/api/admin/users/route";
import { createSession } from "@/server/auth/session";
import { sendQueue } from "@/server/sending/queue";
import { startWorker } from "../../worker/worker";
import { appDb, makeUser } from "../helpers/db";
import { call, type CallResult } from "../helpers/http";

/**
 * Load check (Project Plan 10.3, Test Cases LOAD-001…LOAD-010): the sizes the PRD names (§5.2, §5.5) —
 * a 50,000-address list and a posting to 10,000 people — through the real route handlers and database.
 * Every page a person opens must answer in under 1 second (UI-038); timings are printed for the record.
 */
const BIG = 50_000;
const POSTING = 10_000;
const PAGE_LIMIT_MS = 1000;
const timings: string[] = [];

async function timed(label: string, fn: () => Promise<CallResult>, limitMs: number): Promise<CallResult> {
  const t0 = performance.now();
  const res = await fn();
  const ms = Math.round(performance.now() - t0);
  timings.push(`${label.padEnd(58)} ${String(ms).padStart(6)} ms  (limit ${limitMs})`);
  expect(res.status, `${label}: ${JSON.stringify(res.body).slice(0, 300)}`).toBeLessThan(300);
  expect(ms, `${label} took ${ms} ms`).toBeLessThan(limitMs);
  return res;
}

const addresses = (n: number, tag: string) =>
  Array.from({ length: n }, (_, i) => `person${String(i).padStart(5, "0")}.${tag}@portal.test`).join("\n");

describe("load check (PRD §5.2, §5.5)", () => {
  let db: PrismaClient;
  let user: Record<string, string>;
  let admin: Record<string, string>;
  let bigList = "";
  let midList = "";
  let postingId = "";

  beforeAll(async () => {
    db = appDb();
    user = { ep_session: (await createSession((await makeUser(db)).id)).token };
    admin = { ep_session: (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token };
  });

  afterAll(async () => {
    // Kept as a file for the record (Vitest hides console output of passing tests).
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/load-timings.txt", `Load check ${new Date().toISOString()}\n${timings.join("\n")}\n`);
    await sendQueue().obliterate({ force: true });
  });

  it("LOAD-001 adding 50,000 pasted addresses to one list finishes in under 30 s", async () => {
    bigList = (await call(listCreate, { body: { categoryName: "Fifty thousand" }, cookies: user })).body.id;
    const res = await timed(
      "add 50,000 addresses (paste, 1.4 MB)",
      () =>
        call(addrPost, {
          params: { id: bigList },
          body: { format: "text", content: addresses(BIG, "big") },
          cookies: user,
        }),
      30_000,
    );
    expect(res.body).toMatchObject({ added: BIG, invalidCount: 0, repeatedCount: 0 });
  });

  it("LOAD-002 adding the same 50,000 again finds every repeat and adds none (under 30 s)", async () => {
    const res = await timed(
      "re-add the same 50,000 (all repeats)",
      () =>
        call(addrPost, {
          params: { id: bigList },
          body: { format: "csv", content: `email\n${addresses(BIG, "big")}`, fileName: "again.csv" },
          cookies: user,
        }),
      30_000,
    );
    expect(res.body).toMatchObject({ added: 0, repeatedCount: BIG });
    expect(res.body.repeated).toHaveLength(500); // the report is capped; the count is complete
  });

  it("LOAD-003 any page of the 50,000-address list opens in under 1 s (first, middle, last, sorted, searched)", async () => {
    const get = (path: string) => () => call(addrGet, { method: "GET", path, params: { id: bigList }, cookies: user });
    const base = `/api/mailing-lists/${bigList}/emails`;
    const first = await timed("list page 1 (10 rows)", get(`${base}?page=1&pageSize=10`), PAGE_LIMIT_MS);
    expect(first.body.total).toBe(BIG);
    await timed("list page 1250 of 2500 (20 rows)", get(`${base}?page=1250&pageSize=20`), PAGE_LIMIT_MS);
    const last = await timed("list last page (500 rows)", get(`${base}?page=100&pageSize=500`), PAGE_LIMIT_MS);
    expect(last.body.items).toHaveLength(500);
    await timed("list sorted by email, descending", get(`${base}?sort=email&order=desc`), PAGE_LIMIT_MS);
    await timed("list sorted by date added", get(`${base}?sort=addedAt&order=desc&page=2000`), PAGE_LIMIT_MS);
    await timed("list sorted by status", get(`${base}?sort=status&order=asc`), PAGE_LIMIT_MS);
    const found = await timed("list search 'person49999'", get(`${base}?q=person49999`), PAGE_LIMIT_MS);
    expect(found.body.total).toBe(1);
    const many = await timed("list search '.big@' (matches all)", get(`${base}?q=.big@&page=4000`), PAGE_LIMIT_MS);
    expect(many.body.total).toBe(BIG);
    const none = await timed("list search with no match", get(`${base}?q=nobody-here`), PAGE_LIMIT_MS);
    expect(none.body.total).toBe(0);
  });

  it("LOAD-004 My mailing lists and the Posting page count 50,000 people in under 1 s", async () => {
    await timed(
      "My mailing lists",
      () => call(listGet, { method: "GET", path: "/api/mailing-lists", cookies: user }),
      PAGE_LIMIT_MS,
    );
    const n = await timed(
      "recipient count, 50,000-address list",
      () => call(countGet, { method: "GET", path: `/api/emails/recipient-count?listIds=${bigList}`, cookies: user }),
      PAGE_LIMIT_MS,
    );
    expect(n.body.count).toBe(BIG);
  });

  it("LOAD-005 posting to 10,000 people saves and queues everyone in under 15 s", async () => {
    midList = (await call(listCreate, { body: { categoryName: "Ten thousand" }, cookies: user })).body.id;
    await call(addrPost, {
      params: { id: midList },
      body: { format: "text", content: addresses(POSTING, "mid") },
      cookies: user,
    });
    const res = await timed(
      "Post to 10,000 people (save + queue)",
      () =>
        call(postEmail, {
          body: { subject: "Load check", body: "<p>Hello from the load check</p>", mailingListIds: [midList] },
          cookies: user,
        }),
      15_000,
    );
    postingId = res.body.id;
    expect(res.body.recipientCount).toBe(POSTING);
    expect(await db.emailRecipient.count({ where: { emailId: postingId, status: "PENDING" } })).toBe(POSTING);
    const jobs = await sendQueue().getJobCounts("waiting", "delayed", "prioritized", "active");
    expect(Object.values(jobs).reduce((a, b) => a + b, 0)).toBe(POSTING);
  });

  it("LOAD-006 Status, the posting popup and its recipients open in under 1 s with 10,000 recipients", async () => {
    await timed(
      "Status › Sent list",
      () => call(statusGet, { method: "GET", path: "/api/emails", cookies: user }),
      PAGE_LIMIT_MS,
    );
    const d = await timed(
      "posting popup (counts over 10,000)",
      () => call(postingGet, { method: "GET", params: { id: postingId }, cookies: user }),
      PAGE_LIMIT_MS,
    );
    expect(d.body.counts.pending).toBe(POSTING);
    const r = (path: string) => () =>
      call(recipientsGet, { method: "GET", path, params: { id: postingId }, cookies: user });
    const base = `/api/emails/${postingId}/recipients`;
    await timed("recipients page 1", r(`${base}?page=1`), PAGE_LIMIT_MS);
    await timed("recipients last page (500 rows)", r(`${base}?page=20&pageSize=500`), PAGE_LIMIT_MS);
    await timed(
      "recipients filtered by status",
      r(`${base}?status=PENDING&sort=email&order=desc&page=900`),
      PAGE_LIMIT_MS,
    );
    await timed("recipients search", r(`${base}?q=person09999`), PAGE_LIMIT_MS);
  });

  it("LOAD-007 Admin pages open in under 1 s with this much data", async () => {
    const a = (h: typeof dashboardGet, path: string) => () => call(h, { method: "GET", path, cookies: admin });
    await timed("Admin dashboard", a(dashboardGet, "/api/admin/dashboard"), PAGE_LIMIT_MS);
    await timed("Admin users at a glance", a(usersGet, "/api/admin/users"), PAGE_LIMIT_MS);
    await timed("Admin all mailing lists", a(adminListsGet, "/api/admin/mailing-lists"), PAGE_LIMIT_MS);
    await timed("Admin all emails", a(adminEmailsGet, "/api/admin/emails"), PAGE_LIMIT_MS);
  });

  it("LOAD-008 the worker works through 10,000 recipients, each sent exactly once", { timeout: 600_000 }, async () => {
    const t0 = performance.now();
    const { stop } = startWorker();
    try {
      for (;;) {
        const pending = await db.emailRecipient.count({ where: { emailId: postingId, status: "PENDING" } });
        if (pending === 0) break;
        if (performance.now() - t0 > 540_000) throw new Error(`still ${pending} waiting after 9 minutes`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    } finally {
      await stop();
    }
    const secs = (performance.now() - t0) / 1000;
    timings.push(`worker: 10,000 sent in ${secs.toFixed(1)} s (${Math.round(POSTING / secs)}/s, rate limit 100/s)`);
    expect(await db.emailRecipient.count({ where: { emailId: postingId, status: "SENT" } })).toBe(POSTING);
    // Exactly once: every recipient was claimed and sent a single time.
    const tries = await db.emailRecipient.groupBy({ by: ["attempts"], where: { emailId: postingId }, _count: true });
    expect(tries).toEqual([{ attempts: 1, _count: POSTING }]);
  });
});
