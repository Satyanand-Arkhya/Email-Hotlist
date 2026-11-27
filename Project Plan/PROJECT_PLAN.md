# Arkhya Tech Email Portal — Project Plan

| Item | Value |
|---|---|
| Source of truth | `PRD – Arkhya Tech Email Portal.docx` (v1.1, 26 Nov 2026) |
| Test cases | `Test Cases/` folder (every case has an ID used by the automated tests) |
| Prototype | `Arkhya Tech Email Portal - Prototype 1/hotlist-portal.html` (reference for look and behaviour only) |
| Scope | Release 1 = PRD features 1–16. Release 2 = features 17–18 (resend, templates) |
| Plan version | 1.1 — 27 Nov 2026 (Phase 10) |

---

## 1. Rules we follow on every change (change control)

These rules are mandatory. A task is not "done" until all of them are true.

1. **PRD first.** Any change to behaviour, screens, rules, data or API is written into the PRD (and its revision history) in the same piece of work.
2. **Plan updated.** This plan's task list and status are updated in the same piece of work.
3. **Test cases updated.** New or changed behaviour gets test cases in `Test Cases/` — always both **positive** (it works) and **negative** (it is refused / handled safely) cases.
4. **Automated tests written and passing.** Every test case marked *Auto* has an automated test whose name starts with its ID (for example `AUTH-012`). The full suite must pass — no skipped or disabled tests.
5. **Security checks pass.** Type check, lint (with security rules), dependency audit, Semgrep, secret scan; and the OWASP ZAP baseline scan before each release. No High or Critical finding may be open.
6. **Review.** Every change is reviewed against the PRD and the security checklist (section 6) before it is merged.

### Definition of Done (per task)
- [ ] PRD matches the change
- [ ] Test cases added / updated (positive + negative)
- [ ] Automated tests written; full suite green
- [ ] `tsc --noEmit`, ESLint, Prettier clean
- [ ] `npm audit` (no High/Critical), Semgrep and gitleaks clean
- [ ] Every input validated with Zod on the server; every route checks session, role and ownership
- [ ] Activity log written for every data-changing action
- [ ] Reviewed and merged

---

## 2. Technology (as approved — PRD section 7)

Next.js 16 (App Router; Node.js 24 LTS) + TypeScript strict · Tailwind CSS + shadcn/ui · PostgreSQL 16 + Prisma · own database sessions (httpOnly / Secure / SameSite=Strict cookie, hashed token) · Argon2id · HMAC-SHA256 for codes and reset tokens · Zod · rate-limiter-flexible + Redis · Tiptap · sanitize-html + DOMPurify · PapaParse · `EmailSender` interface (SMTP → Mailpit now; production third-party API later) · BullMQ + Redis worker · Docker Compose · Vitest + Testcontainers · Playwright · ESLint (security plugin), Semgrep, gitleaks, npm audit, OWASP ZAP · GitHub Actions.

---

## 3. Phases and tasks

Status key: ☐ not started · ◐ in progress · ☑ done

### Phase 0 — Documents and set-up
| # | Task | Status |
|---|---|---|
| 0.1 | Understand PRD v1.0 and prototype | ☑ |
| 0.2 | Agree changes (naming, hard delete of failed addresses, Add user = name + email + Save & send, API routes, sending provider later) | ☑ |
| 0.3 | Agree technology stack | ☑ |
| 0.4 | Update PRD to v1.1 (v1.0 kept in `Archive/`) | ☑ |
| 0.5 | Create Project Plan and Test Cases | ☑ |
| 0.6 | Create the code repository (git), `.gitignore`, `.env.example`, README | ☑ (git initialised; first commit waits for approval) |
| 0.7 | Docker Compose for PostgreSQL, Redis and Mailpit (local, 127.0.0.1 only, own host ports) | ☑ |
| 0.8 | Next.js 16 project, TypeScript strict, Tailwind, ESLint (security plugin), Prettier. shadcn/ui is added in Phase 2 with the first screens | ☑ |
| 0.9 | Test set-up: Vitest + Testcontainers, Playwright, Mailpit helper for reading emails in tests | ☑ |
| 0.10 | CI (GitHub Actions): type check, lint, unit/integration, E2E, npm audit, Semgrep, gitleaks | ☑ (workflow written; runs once the repo is on GitHub) |
| 0.11 | Environment settings checked at start-up (app refuses to start if a secret is missing) | ☑ |

**Phase 0 result (26 Nov 2026):** unit 11/11 · integration 3/3 · E2E 6/6 (desktop + phone) · typecheck, lint, format clean · audit: 0 High/Critical · Semgrep 0 findings · gitleaks 0 leaks.

### Phase 1 — Data and security foundation
| # | Task | Test cases | Status |
|---|---|---|---|
| 1.1 | Prisma schema: the 11 tables in PRD §8, indexes, unique rules (partial unique for non-deleted rows, in SQL) | DATA-* | ☑ |
| 1.2 | ActivityLog append-only: app DB role has no UPDATE/DELETE/TRUNCATE + trigger blocks everyone | ACT-004, DATA-008, SEC-058 | ☑ |
| 1.3 | Seed script: one Admin from environment settings (no default password in code) | — (manual: `pnpm db:seed` twice) | ☑ |
| 1.4 | Security headers + per-request CSP nonce (proxy.ts); Cache Components off so every page carries a nonce | SEC-022, SEC-031, SEC-032 | ☑ |
| 1.5 | Request guard (`route()` wrapper): same-site check → session + Active → role → Zod body/query → handler; generic 500s | SEC-001…006, SEC-011/012/018/026/033/042 | ☑ |
| 1.6 | Shared helpers: list query params (sort whitelist, page, pageSize 1–500), error responses, sessions, crypto, Argon2id, logger with redaction | UI-025/026/031/034, SEC-057/059/060, AUTH-041…049 | ☑ |
| 1.7 | Rate limiter (Redis, fail closed) | SEC-041 | ☑ |

**Phase 1 result (26 Nov 2026):** unit 51 · integration 52 · E2E 20 (desktop + phone) — all passing · typecheck, lint (0 warnings), format clean · audit 0 High/Critical · Semgrep 0 findings. One real bug found by E2E (routes without URL parameters returned 500) and fixed with a regression test (INFRA-032).

Set-up order for a new environment: `pnpm services:up` → `pnpm db:migrate` → `pnpm db:app-role` → `pnpm db:seed`.

### Phase 2 — Login (Feature 1, 2)
| # | Task | Test cases | Status |
|---|---|---|---|
| 2.1 | `POST /api/auth/login` (Argon2id verify, generic errors, Inactive refused, pending sign-in) | AUTH-001…018 | ☑ |
| 2.2 | Sign-in code: create, hash, email, 10 min, one use, 5 tries, resend invalidates old | AUTH-021…037 | ☑ |
| 2.3 | Sessions: create, idle 60 min / max 12 h, logout, end on Inactive / reset; `/api/auth/me` | AUTH-041…052 | ☑ |
| 2.4 | Forgot / reset password (30 min, one use, same answer for unknown email, token in URL fragment) | AUTH-056…069 | ☑ |
| 2.5 | Screens: Login, Sign-in code, Forgot password, Set password (PRD §4.2 layout); signed-in shell (top bar, account menu, side menu) with placeholder pages; shadcn/ui (Radix) added | AUTH-E2E, UI-002…008, SEC-062 | ☑ |

**Phase 2 result (26 Nov 2026):** unit 51 · integration 95 · E2E 60 (desktop + phone) — all passing, E2E stable over 3 repeated runs · typecheck, lint (0 warnings), format clean · audit 0 High/Critical · Semgrep 0 findings (now also React rules).
Found and fixed: (1) forms could fall back to a GET submission before the page loaded (password in URL) → POST + submit disabled until loaded (SEC-062); (2) the Admin menu row made phone pages wider than the screen → grid columns minmax(0,…) (UI-006); (3) `NODE_ENV` in `.env` broke production builds started by the test runner → removed from `.env`; (4) test server's APP_URL must equal its real address or the same-site check refuses form posts (correct behaviour) → set by the Playwright config.

### Phase 3 — Sending service and background worker
| # | Task | Test cases | Status |
|---|---|---|---|
| 3.1 | `EmailSender` interface; SMTP adapter (Mailpit) with error classification; simulated provider for dev/tests (refused on a public server) | SEND-001…003, 014…016 | ☑ |
| 3.2 | BullMQ 6 queue (one job per recipient, job id = recipient id) + separate worker process (`pnpm worker`); retries with exponential back-off; claim so no recipient is sent twice; safety-net re-queue every 5 min | SEND-004…013 | ☑ |
| 3.3 | Bounce webhook: signature over exact body, 5-minute window, each report applied once (Redis), unknown ids acknowledged | SEND-021…027 | ☑ |
| 3.4 | **Production sending service adapter** — *blocked: waiting for the third-party API* (must implement `send` with idempotency key if supported, and `readWebhook`) | SEND-PROD-* | ☐ blocked |

**Phase 3 result (26 Nov 2026):** unit 57 · integration 116 (stable over 3 runs) · E2E 60 (stable over 3 runs) — all passing · typecheck, lint, format clean · audit 0 High/Critical · Semgrep 0 findings.
Notes: BullMQ 6 chosen over 5 (current major). Its optional native add-on `msgpackr-extract` stays blocked from running install scripts (pure-JS fallback is used). The worker loads `.env` with Node's `--env-file-if-exists` and checks settings before loading anything else. Fixed a test race (two pages with the same field label) in the reset-password E2E test.

### Phase 4 — Admin: users (Features 3, 4, 5, 6)
| # | Task | Test cases | Status |
|---|---|---|---|
| 4.1 | Add user (name + email, Save & send, random password, email login details; email failure → nothing saved) | ADM-001…015 | ☑ |
| 4.2 | Edit user, Active / Inactive (ends sessions; confirmation before Inactive) | ADM-016…025 | ☑ |
| 4.3 | Users page, user popup with 5 tabs, Total emails popup; `/api/admin/emails` (All/Sent/Failed) and `/api/admin/removed-emails` built here with user filter (also used by Admin Status in Phase 8) | ADM-031…041 | ☑ |
| 4.4 | Shared UI (pulled forward from Phase 9): server-sorted DataTable, page numbers, Rows per page 5/10/20/Custom 1–500 kept until log out, Popup (one at a time, full screen on phones), tabs, pills | UI-021…046 | ☑ |

**Phase 4 result (26 Nov 2026):** unit 57 · integration 142 · E2E 79 (desktop + phone, admin suite stable over repeated runs) — all passing · typecheck, lint, format clean · audit 0 High/Critical.
Found and fixed: a name with a line break was silently collapsed to a space instead of refused (ADM-010); the search debounce sent people back to page 1 if they paged within 300 ms of opening a page (UI-037b).

### Phase 5 — User: mailing lists (Features 11, 12, 13)
| # | Task | Test cases | Status |
|---|---|---|---|
| 5.1 | Create / rename / soft delete mailing lists (unique category per user, any case) | ML-001…018 | ☑ |
| 5.2 | Address parser shared by browser and server (typed, pasted, CSV; tidy; invalid; duplicates; "original → saved"; no guessing on joined text; ReDoS-safe) | ML-021…043 | ☑ |
| 5.3 | File upload: CSV/TXT read in the browser, sent as text; one 20 MB limit (setting) checked before reading; binary refused; batched inserts (100k in one go) | ML-061…071 | ☑ |
| 5.4 | Remove address (soft delete); My mailing lists page and list popup (rename, delete with confirmation, New posting link) | ML-076…083 | ☑ |

**Phase 5 result (26 Nov 2026):** unit 76 · integration 162 · E2E 97 (stable over repeated runs) — all passing · typecheck, lint, format clean · audit 0 High/Critical · custom Semgrep SQL rules added (and proven to catch unsafe SQL).
Found and fixed: the parser shortened `üser@x.com` to `ser@x.com` (now listed as can't be read); the add-addresses text box shared its accessible name with its section; two end-to-end tests could act on the wrong row while a table was still loading ("Loading…" row) — tests now wait for the exact row. Semgrep's `p/sql-injection` pack hangs in this Semgrep version; replaced by project rules in `.semgrep/rules.yml` (no `$queryRawUnsafe`/`$executeRawUnsafe`, `Prisma.raw` only in the SQL helper, no string-built tagged SQL). Semgrep now runs with `--disable-version-check` (its online version check was hanging).

### Phase 6 — Posting (Feature 14)
| # | Task | Test cases | Status |
|---|---|---|---|
| 6.1 | Posting page: read-only From, list picker (one / several / All, ?list= preselect), Tiptap editor (CSS injection off for CSP), live recipient count | POST-001…020 | ☑ |
| 6.2 | `POST /api/emails`: sanitise HTML (sanitize-html, shared policy), plain-text version, distinct recipients in one INSERT…SELECT, recipientCount, EMAIL_SENT, queue after commit (safety net on failure); `GET /api/emails/recipient-count` | POST-021…045 | ☑ |
| 6.3 | After Post → `/status?tab=sent&posting=<id>` with the posting popup showing progress | POST-046…050 | ☑ (completed in Phase 7) |

**Phase 6 result (26 Nov 2026):** unit 86 · integration 173 · E2E 115 (posting + admin suites stable over 3 runs) — all passing · typecheck, lint, format clean · audit 0 High/Critical.
Notes: highlight uses a background-colour style (one fewer tag than `<mark>`); `rgba()` colours are not kept (the editor produces hex) so the CSS patterns stay flat (ReDoS-safe). Display-time cleaning (DOMPurify) is built and unit-tested; the message viewer that uses it comes in Phase 7. Test fixes: an admin pager test matched "Page 2xx" for "Page 2"; keyboard input in a phone test could go to a toolbar button.

### Phase 7 — Status (Features 15, 16)
| # | Task | Test cases | Status |
|---|---|---|---|
| 7.1 | User Status: Sent / Failed / Bounced tabs (search, sort, pages; Sent refreshes while sending), posting popup (message cleaned again with DOMPurify, lists as text, counts filter recipients, live progress), `?tab=` / `?posting=` | STAT-001…025 | ☑ |
| 7.2 | Failed tab: checkboxes, select-all across pages (`{ all: true }`), Delete selected → **permanent delete** (all-or-nothing, FAILED_DELETED log) | STAT-026…045 | ☑ |
| 7.3 | Bounced marking (address stays in its list, marked Bounced) — built in Phase 3, shown here | STAT-046…055 | ☑ |
| 7.4 | Recipients routes (user and Admin) for large postings; Admin email detail route (used by Phase 8) | STAT-005/006 | ☑ |

**Phase 7 result (26 Nov 2026):** unit 86 · integration 186 · E2E 129 (the worker now runs during E2E; Status suite stable over repeated runs) — all passing · typecheck, lint, format clean · audit 0 High/Critical.
Found and fixed: the test runner gave fast retry settings only to the worker, but retry plans are fixed when the web app queues a recipient → both processes now get them; Failed/Bounced tabs show results so far (they don't poll) → tests re-open the tab until the worker has finished; "Delivered at" renamed "Sent at" (a bounce can follow acceptance).

### Phase 8 — Admin views (Features 7, 8, 9, 10)
| # | Task | Test cases | Status |
|---|---|---|---|
| 8.1 | Dashboard: 5 totals (each opens its list), users at a glance (search; per-user lists / sent / failed open their lists; row opens the user), Needs attention | DASH-* | ☑ |
| 8.2 | Admin Mailing lists page (user filter with Find user, search, Deleted label) + view-only popup (addresses, emails sent, removed addresses) | AML-* | ☑ |
| 8.3 | Admin Status: All / Sent / Failed / Bounced, user filter, search, email popup with sender | AST-* | ☑ |
| 8.4 | Activity log in the user popup (newest first, read-only) — built in Phase 4 | ACT-* | ☑ |

**Phase 8 result (26 Nov 2026):** unit 86 · integration 197 · E2E 143 — all passing · typecheck, lint, format clean · audit 0 High/Critical.
Found and fixed: the user filter only offered the first 500 users (now a server-side "Find user" search); Users at a glance had no search (added); a test helper waited for "a first row", which can be the "Loading…" placeholder — tests now wait until the table is no longer busy.

### Phase 9 — Shared UI behaviour
| # | Task | Test cases | Status |
|---|---|---|---|
| 9.1 | Layout: top bar, logo, avatar menu, fixed side menu, narrow-screen menu | UI-001…008 | ☑ (built in Phase 2, tested here) |
| 9.2 | Tables: server-side sort, pages, Rows per page (5/10/20/Custom 1–500, kept until log out) | UI-021…038 | ☑ (built in Phase 4) |
| 9.3 | Popups: one at a time, no nested popups, Escape / close / outside click, keeps page state; full screen on phones; focus returns to the opener | UI-041…046 | ☑ |
| 9.4 | Accessibility: WCAG 2.1 AA scans (axe-core) on every screen and popup, desktop + phone; keyboard-only flow | A11Y-*, UI-045, UI-046b | ☑ |

**Phase 9 result (26 Nov 2026):** unit 86 · integration 197 · E2E 156 passed, 2 skipped by design (desktop-only / phone-only checks) — all passing · typecheck, lint, format clean.
Found and fixed (accessibility): pill text contrast below 4.5:1 (green, amber); accessible names that didn't include the visible text (avatar initials, dashboard tiles, numbers over 999); keyboard focus not returning to the row after closing a popup.

### Phase 10 — Hardening and release
| # | Task | Test cases | Status |
|---|---|---|---|
| 10.1 | Full regression: every test case in `Test Cases/` passes | all | ☑ |
| 10.2 | OWASP ZAP baseline scan (signed out + signed in as Admin, through the real HTTPS proxy); fix every Medium and above | INFRA-116, INFRA-120 | ☑ |
| 10.3 | Load check: posting to 10,000 addresses; list of 50,000 addresses pages fast (`pnpm test:load`) | LOAD-001…008 | ☑ |
| 10.4 | Backups and restore test for PostgreSQL (`ops/backup.sh`, `ops/restore.sh`, `ops/backup-restore-check.sh`) | DATA-040…049 | ☑ |
| 10.5 | Production sending connected and tested: Microsoft 365 as alerts@arkhyatech.com (OAuth or password, STARTTLS 587), test mode for the first 3–4 emails | SEND-040…055, SEC-060…064, POST-060…063 | ☑ built and tested locally · ☐ real Microsoft 365 test (needs the tenant set-up in deploy/README.md) |
| 10.6 | Deploy set-up (Docker images, Compose, Caddy HTTPS) and smoke test (`ops/prod-smoke.sh`); real server + domain still needed | INFRA-100…116 | ☑ set-up · ☐ real server |
| 10.7 | Check PRD success measures (§6.2) | SM-001…004 | ☑ (SM-002 measured after go-live) |
| 10.8 | End-to-end tests use their own throw-away database and Redis database, recreated every run | INFRA-040…043 | ☑ |

**Phase 10 result (27 Nov 2026):** unit 91 · integration 198 · E2E 160 passed, 2 skipped by design · load 8 · backup/restore 10 · production smoke 18 (with ZAP) — all passing · typecheck, lint, format clean · `pnpm audit` 0 High/Critical (2 Moderate, dev-only, R6) · gitleaks: nothing in files that are committed · Semgrep: 0 findings (160 rules incl. Dockerfile and Compose rules, 179 files).

Found and fixed:
- **Sending:** an accepted-and-bounced email was saved as Sent, then as Bounced a moment later. Status could catch it in between, show "Delivered 3", and stop refreshing. Now both are saved in one step (SEND-002, SEND-002b).
- **Build:** the production build needed the real settings (the database client read them while routes were loaded), so an image couldn't be built without secrets. The client is now created on first use (INFRA-100).
- **Headers:** `Cross-Origin-Embedder-Policy: require-corp` added (ZAP Low 90004, Spectre isolation).
- **Proxy:** Caddy now has a default certificate for clients that send no server name (found by ZAP's TLS handshake).
- **Tests:** a secret-looking test key is now made at run time.

Accepted with reason: ZAP Medium 10202 "Absence of Anti-CSRF Tokens". ZAP only looks for a hidden token field in HTML forms. The portal's forms send JSON with fetch, and every changing request needs the portal's own Origin / Sec-Fetch-Site. A cross-site form can't send JSON, and cookies are SameSite=Strict. This is proven live through the proxy by INFRA-116, and by AUTH-018, SEC-011 and SEC-012.

Load timings (first run): every page over the 50,000-address list and the 10,000-recipient posting answers in 9–103 ms (limit 1 s). Adding 50,000 addresses takes 6.3 s; posting to 10,000 people takes 0.9 s; the worker sends 10,000 in 153 s (65/s with a 100/s limit), each exactly once.

How to run the operations checks (all also run in CI job "operations"):
- `bash ops/prod-smoke.sh`: builds and starts the full production stack with throw-away secrets, checks it, removes it. Add `ZAP=1` for the OWASP ZAP scan.
- `bash ops/backup-restore-check.sh`: backup → restore into a scratch database → identical row counts and database rules.
- `pnpm test:load`: the load check.
- Deployment steps: `email-portal/deploy/README.md`.

**Change 27 Nov 2026 — sending address (risk R7):** all email comes from `alerts@arkhyatech.com`. Postings are sent as "User name <alerts@arkhyatech.com>" with Reply-To set to the user; system emails as "Arkhya Tech Email Portal <alerts@arkhyatech.com>". The Posting page shows From name, From email ID and Replies go to, all read-only. The setting is checked strictly at start-up (one address; no header injection); a test domain is refused on a real server. Tests: SEND-001 (updated), SEND-001b, SEND-030…032, SEC-051r…u, POST-001/002 (updated) — unit 98 · integration 199 · E2E posting/a11y/layout passing.

**Change 27 Nov 2026 — Microsoft 365 sending (10.5):** mail currently lives in Microsoft 365, so sending goes through `smtp.office365.com:587` (STARTTLS, TLS ≥ 1.2, certificate checked) as alerts@arkhyatech.com.
- **Sign-in:** an Entra app with SMTP.SendAsApp (OAuth client credentials; token cached in memory and renewed early; secret never logged) or the mailbox password while Microsoft still allows it.
- **Speed:** 25 a minute (Microsoft allows about 30).
- **Test mode:** `SEND_TEST_ALLOWLIST` and `SEND_TEST_MAX_RECIPIENTS=4`. The posting is refused inside its transaction, and the sender is a second guard. A "Test mode" note shows on Posting.
- **New check:** `pnpm mail:test <address>`.
- **Smoke check:** the mailbox now behaves like Microsoft 365 (STARTTLS on 587 plus sign-in; wrong password and unknown certificate refused).
- **Limitation:** Microsoft reports most bad addresses later by email to the alerts inbox; through SMTP the portal can't read those, so they show as Delivered (PRD §9.2).
- **Tests:** unit 112 · integration (test mode, sending, posting) 31 · smoke 16 passing.
- **Set-up steps:** `email-portal/deploy/README.md` › Microsoft 365.

**Change 27 Nov 2026 — screens restyled to the prototype (product owner request):** screenshots of the prototype and the app were compared screen by screen, then:
- **Shared look:** the prototype's palette as named theme colours (light and dark, following the device setting), and IBM Plex Sans/Mono fonts (self-hosted).
- **Shared components:** buttons, inputs, tabs (underlined, with counts), tables (panel, uppercase headings, pager inside), pills with a dot, number tiles, dotted number links, a side menu grouped under headings, page subtitles, popups (header with status and actions, grey body of panels).
- **Layouts:** two-column Posting; mailing-list popup with Addresses on the left and Add addresses on the right; a sent email shows tiles, Message and Sent to panels, and Recipients; Status tabs and search sit inside one panel; the Dashboard has tile detail lines and a Needs attention panel.
- **Dashboard API:** returns `activeUsers`, `addresses`, `peopleReached`, `postingsWithFailures` for those detail lines.
- **Accessibility:**
  - The prototype's orange on pale orange measured below 4.5:1, so text on pale orange uses a deeper orange (#9a3412).
  - A long subtitle pushed the search box onto a second line at 1280px; the title block now shrinks instead.
  - New test A11Y-006 checks dark mode.
- **Tests:** unit + integration 317 · E2E 162 passed, 2 skipped by design · typecheck, lint, format clean.

**Change 27 Nov 2026 — Appearance: Light / Dark / Auto (product owner choice):**
- **Where:** in the account menu. Auto (the default) follows the device.
- **How it's saved:** the choice goes in a plain `ep_theme` cookie (SameSite=Strict, Secure on https, 1 year). The server reads it and renders `<html data-theme>`, so there's no flash and no inline script (CSP unchanged). An unknown or tampered value counts as Auto.
- **Accessibility:** the account menu is now non-modal (axe found hidden-but-focusable page controls while it was open); it still closes on Escape or a click outside.
- **Tests:** UI-050…053, A11Y-007 (unit 2, E2E 10) · unit + integration 319 · E2E 172 passed, 2 skipped by design.

### Release 2 (later)
Feature 17 (Resend failed) · Feature 18 (Email templates).

---

## 4. Code repository layout

```
email-portal/
  src/app/            pages (login, admin, user) and /api route handlers
  src/server/         auth, sessions, guards, rate limit, services, email sender, queue
  src/lib/            shared Zod schemas, address parser, HTML sanitiser config
  worker/             BullMQ worker process (bundled to dist/worker.mjs for the image)
  prisma/             schema.prisma, migrations, seed
  scripts/            db-app-role (app account password), e2e-prepare (throw-away E2E database)
  tests/unit/         Vitest unit tests            (names start with test case IDs)
  tests/integration/  Vitest + Testcontainers API tests
  tests/load/         Vitest load check (50,000-address list, 10,000-person posting)
  tests/e2e/          Playwright tests (own database email_portal_e2e + Redis db 1)
  ops/                backup, restore, backup-restore-check, prod-smoke (+ OWASP ZAP)
  deploy/             docker-compose.prod.yml, Caddyfile, .env.production.example, README (runbook)
  Dockerfile          app, worker and migrate images (non-root, read-only at run time)
  docker-compose.yml  local postgres, redis, mailpit
```

## 5. Risks and open items

| # | Item | Impact | Action |
|---|---|---|---|
| R1 | Production sending service (third-party API) not yet provided | Can't receive real bounce reports (Microsoft 365 SMTP sending works now, see 10.5) | Build behind `EmailSender`; Mailpit + simulated provider until then (task 3.4 / 10.5) |
| R2 | Hard delete of failed addresses removes them from the Admin's view too | Less history for the Admin | Agreed by product owner 26 Nov 2026; FAILED_DELETED activity entry keeps who/what/when; Email.recipientCount keeps totals |
| R3 | "No limits" on sending and uploads | Server load / abuse | Background sending; 20 MB per file cap (setting); rate limits on auth only |
| R4 | Sending-service daily limits | Postings may be throttled | Choose a production plan sized for volume |
| R5 | Approvers' names not yet confirmed (PRD document control) | Sign-off | Product owner to confirm |
| R6 | 2 Moderate advisories in test-only tooling (glob, minimatch via testcontainers > archiver); not shipped in the app; fix needs a major upgrade upstream | Low (dev machines / CI only) | Re-check each phase (still 2 Moderate on 27 Nov 2026; none in the production images' dependencies); override once testcontainers updates. High `effect` advisory fixed via override |
| R8 | Production must run behind a reverse proxy (HTTPS + real client IP for rate limits); the app refuses to start on a public address without TRUSTED_PROXY_HOPS ≥ 1 | Misconfigured deploy can't start | **Done (Phase 10):** Caddy in `deploy/docker-compose.prod.yml` with TRUSTED_PROXY_HOPS=1; fake X-Forwarded-For proven not to bypass limits (INFRA-112) |
| R10 | Microsoft 365 limits (≈30/min, 10,000 recipients/day per mailbox); password SMTP sign-in being retired by Microsoft; client secret expires | Large postings take hours; sending stops if the secret expires | 25/min setting; OAuth app sign-in; renew the client secret before its expiry date (note it in the IT calendar); move big volumes to a sending API later |
| R9 | Real server, domain and DNS not yet provided | Can't go live | Set-up is ready and smoke-tested (`deploy/README.md`); needs a Linux server with Docker, a DNS name, the provider's SMTP/API details |
| R7 | Sending "from the user's own email address" would need every user's address/domain verified (SPF/DKIM) | Emails rejected or marked spam | **Decided 27 Nov 2026 (product owner):** every email comes from **alerts@arkhyatech.com**; postings show the user's name and set Reply-To to the user; PRD §5.3 updated. Production provider must verify arkhyatech.com (SPF, DKIM, DMARC) |

## 6. Security checklist (reviewed on every change)

- Authentication: Argon2id; sign-in code every login; generic error messages; rate limits; sessions hashed, httpOnly, Secure, SameSite=Strict; idle + absolute expiry; ended on logout / reset / Inactive.
- Authorisation: every route checks session + Active + role + ownership; another user's item → 404; wrong role → 403.
- Input: Zod on every route; sort columns whitelisted; pageSize 1–500; file type/size checked.
- Output: HTML sanitised on save and on display; React escaping everywhere else; no `dangerouslySetInnerHTML` except sanitised message body.
- CSRF: SameSite=Strict + Origin check on POST/PATCH/DELETE.
- Injection: Prisma only, no raw SQL with user input; email headers built by the mail library (no header injection via name/subject).
- Webhooks: signature verified before anything is read; replayed/old events refused.
- Secrets: only in environment settings; gitleaks in CI; nothing secret in logs.
- Headers: CSP, HSTS, frame-ancestors 'none', nosniff, Referrer-Policy, COOP/CORP/COEP (cross-origin isolation).
- Deployment: only the HTTPS proxy is reachable; database and queue on an internal network; containers non-root, read-only, no capabilities; secrets only in the server's env file (never in images); TLS to the mail server verified.
- Backups: nightly `ops/backup.sh` with checksum; monthly restore test.
- Audit: ActivityLog append-only at the database level.
- Dependencies: npm audit / Semgrep in CI; lockfile committed.
