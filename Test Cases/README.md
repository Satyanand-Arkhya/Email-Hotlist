# Test Cases — Arkhya Tech Email Portal

Source of truth: `PRD – Arkhya Tech Email Portal.docx` v1.1. Plan: `Project Plan/PROJECT_PLAN.md`.

## Rules
1. Every PRD change adds or updates test cases here in the same piece of work.
2. Every feature has **positive** cases (it works) and **negative** cases (bad input, wrong user, wrong state is refused safely).
3. Every case marked **Auto** has an automated test whose name starts with the case ID, e.g. `it('AUTH-012 wrong password shows generic error', …)`.
4. Release gate: **all cases pass**. No skipped tests. A failing case blocks the merge.

## Columns
| Column | Meaning |
|---|---|
| ID | Unique, never reused. Prefix = area |
| Type | **P** positive · **N** negative · **S** security (attack / abuse) |
| Level | **U** unit (Vitest) · **I** integration/API (Vitest + Testcontainers, real Postgres/Redis/Mailpit) · **E** end-to-end (Playwright) |
| PRD | Feature number (F1–F16) or section (§5.1 …) |

## Files
| File | Area | Prefix |
|---|---|---|
| [TC-01-Auth.md](TC-01-Auth.md) | Login, sign-in code, sessions, forgot / reset password, Inactive | AUTH |
| [TC-02-Admin-Users.md](TC-02-Admin-Users.md) | Add user (Save & send), edit, Active/Inactive, Users page, user popup | ADM |
| [TC-03-Mailing-Lists.md](TC-03-Mailing-Lists.md) | Create, rename, delete, add addresses (typed / CSV), remove | ML |
| [TC-04-Posting-Sending.md](TC-04-Posting-Sending.md) | Posting page, send API, worker, bounce webhook, load check | POST, SEND, LOAD |
| [TC-05-Status.md](TC-05-Status.md) | User Status tabs, permanent delete of failed addresses, bounced | STAT |
| [TC-06-Admin-Views.md](TC-06-Admin-Views.md) | Dashboard, Admin Mailing lists, Admin Status, Activity log | DASH, AML, AST, ACT |
| [TC-07-UI-Tables-Popups.md](TC-07-UI-Tables-Popups.md) | Layout, sorting, pages, popups | UI |
| [TC-08-Security.md](TC-08-Security.md) | Cross-cutting security / attack tests | SEC |
| [TC-09-Data.md](TC-09-Data.md) | Database rules and consistency of counts | DATA |
| [TC-10-Setup.md](TC-10-Setup.md) | Settings check at start-up, test environment, base headers; production stack smoke check, OWASP ZAP, backup/restore, E2E database | SEC-051x, INFRA, DATA-04x |

## Levels added in Phase 10
- **L** = load check (`pnpm test:load`, Vitest + real containers) · **Ops** = operations scripts in `email-portal/ops/` (run in CI job "operations")

## Test data (seeded for tests)
- Admin: `admin@portal.test` (password from test env)
- Users: `user.a@portal.test` (Active), `user.b@portal.test` (Active), `user.c@portal.test` (Inactive)
- Simulated provider outcomes by domain: `*@bounce.test` → BOUNCED, `*@nonexist.test` → NOT_FOUND, `*@fail.test` → FAILED (temporary error), anything else → SENT
- All email in tests goes to **Mailpit**; tests read sign-in codes / login details / reset links from it.

## Status tracking
Run results are produced by CI (`npm run test:all`) as a report. A case is **Pass** only if its automated test (or recorded manual run for *Manual* cases) passed on the current build.
