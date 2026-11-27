# TC-10 — Set-up, settings and test environment (Project Plan Phase 0, PRD §7, §9.2)

| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-051a | P | Complete, strong settings | Accepted; defaults applied (SMTP_SECURE false, UPLOAD_MAX_MB 20, TRUSTED_PROXY_HOPS 0) | U |
| SEC-051b | N | Required secret missing | Refused, names the setting | U |
| SEC-051c | N | Empty value (`KEY=`) | Treated as missing | U |
| SEC-051d | N | Secret shorter than 32 characters | Refused | U |
| SEC-051e | S | Placeholder-looking secret (changeme, secret, `<...>`) | Refused | U |
| SEC-051f | N | URL still has `<placeholder>` or wrong protocol | Refused | U |
| SEC-051g | S | Production with http APP_URL or unencrypted remote SMTP | Refused | U |
| SEC-051h | S | Error message never prints the setting's value | Value absent from message | U |
| SEC-051i | N | Out-of-range / non-numeric numbers | Refused | U |
| SEC-051j | P | Production allows plain http / SMTP only to localhost / 127.0.0.1 (local production build); `localhost.evil.test` still refused | As stated | U |
| SEC-051k | S | Server started with bad settings | Prints which settings are wrong and **exits with code 1** (does not run half-configured) | Manual / CI |
| SEND-010 | N | EMAIL_PROVIDER missing or unknown | Refused | U |
| INFRA-001 | P | PostgreSQL 16 reachable in test environment | Version 16.x | I |
| INFRA-002 | S | Redis requires its password | With password: PONG; without: handshake refused (NOAUTH) | I |
| INFRA-003 | P | Mailpit API reachable and can be emptied | Empty list after clear | I |
| INFRA-010 | P | Production build starts and shows product name | Title and heading "Arkhya Tech Email Portal" (desktop + phone) | E |
| SEC-031a | S | Base security headers on every response | nosniff, X-Frame-Options DENY, Referrer-Policy, COOP, Permissions-Policy (CSP added in Phase 1.4) | E |
| SEC-033a | S | Unknown page | 404 without stack traces or file paths | E |
| INFRA-020 | S | Local services only listen on 127.0.0.1 | `docker compose ps` shows 127.0.0.1 bindings only | Manual |
| INFRA-021 | S | Dependency audit | No High / Critical (`pnpm audit --audit-level high`) | CI |
| SEC-051l | S | A public production address needs TRUSTED_PROXY_HOPS ≥ 1 (localhost builds exempt) | Refused otherwise | U |
| INFRA-030 | P | Health check ok when database and Redis answer, no details | `{"status":"ok"}` | I |
| INFRA-031 | P | Health endpoint on the real server: 200, no-store, security headers | As stated | E |
| INFRA-032 | N | Routes without URL parameters work however Next.js passes the context (regression: found by INFRA-031) | 200 | I |

## Added in Phase 10 — hardening and release (automated)

### Separate end-to-end database (Project Plan 10.8) — `scripts/e2e-prepare.ts`, run by Playwright before the app starts
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| INFRA-040 | P | Every E2E run starts on an empty `<name>_e2e` database (real migrations + app account) and Redis database 1 | Development data never touched; tests see only their own data | E (every run) |
| INFRA-041 | N | Prepare pointed at a database whose name doesn't end in `_e2e` (incl. `email_e2e_portal`, `x_e2e;drop`, `E2E_e2e`, `_e2e`) | Refused before connecting; nothing dropped | U |
| INFRA-042 | N | Prepare pointed at Redis database 0, or no number given | Refused; nothing emptied | U |
| INFRA-043 | N | App and owner URLs point at different databases; or a setting missing | Refused | U |

### Production stack smoke check (Project Plan 10.6) — `bash ops/prod-smoke.sh` (CI job "operations")
Builds the three images, starts Caddy (HTTPS) → app, worker, PostgreSQL, Redis with throw-away secrets, checks from outside, removes everything.
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| INFRA-100 | P | Images build from a clean checkout **without any .env** (regression: the build read settings while loading routes); migrations + app account + first Admin run; all services healthy | As stated | Ops |
| INFRA-101 | P | Health check over HTTPS through the proxy | `{"status":"ok"}` | Ops |
| INFRA-102 | S | Plain http | Redirected to https | Ops |
| INFRA-103 | S | Security headers through the proxy | CSP with nonce, HSTS 2 years, X-Frame-Options DENY; no Server / X-Powered-By / Via | Ops |
| INFRA-104 | S | Database, queue, app and worker publish no ports | Only Caddy reachable from outside | Ops |
| INFRA-105 | S | Database/queue network | Internal: no route to the internet | Ops |
| INFRA-106 | S | App and worker user | Not root | Ops |
| INFRA-107 | S | Read-only containers (positive + negative: /tmp writable, /app and / not) | As stated | Ops |
| INFRA-108 | P | Worker process starts | "worker started" | Ops |
| INFRA-109 | S | App and worker environment | No database-owner password, no first-Admin password | Ops |
| INFRA-110 | P | Real sign-in over HTTPS: password → emailed code → session | `__Host-` session cookie; signed in as Admin | Ops |
| INFRA-111 | S | Post from another site through the proxy | 403 | Ops |
| INFRA-112 | S | Fake X-Forwarded-For on every try | Per-address sign-in limit still applies (429 by try 21) | Ops |
| INFRA-113 | S | Request body over 25 MB | 413 at the proxy | Ops |
| INFRA-114 | S | Admin API without session | 401 | Ops |
| INFRA-115 | S | Email transport TLS is verified (positive + negative): trusted CA accepted, unknown certificate refused | As stated | Ops |
| INFRA-116 | S | Login CSRF: other-site Origin, no Origin/Referer, `Sec-Fetch-Site: cross-site`, form-style body | 403, 403, 403, 415 | Ops |
| INFRA-120 | S | OWASP ZAP 2.16.1 baseline scan, signed out and signed in as Admin (`ZAP=1`) | No Medium/High. Accepted with reason: 10202 "Absence of Anti-CSRF Tokens" — forms post JSON by fetch; Origin + Sec-Fetch-Site + JSON-only + SameSite=Strict (proven by INFRA-116, AUTH-018, SEC-011/012). Fixed: 90004 Spectre isolation (COEP added) | Ops |

### Backup and restore (Project Plan 10.4) — `bash ops/backup-restore-check.sh`
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| DATA-040 | P | Backup | Custom-format dump + `.sha256`; checked with pg_restore before it is final; no `.partial` left | Ops |
| DATA-041 | S | Backup file permissions (Linux) | 600 (owner only) | Ops (CI) |
| DATA-042 | N | Restore without `--yes` | Refused | Ops |
| DATA-043 | S | Restore target `x";DROP` / `postgres` | Refused (name rule / system database) | Ops |
| DATA-044 | N | Restore a file that doesn't exist | Refused | Ops |
| DATA-045 | S | Restore a damaged or changed file | Refused: checksum does not match | Ops |
| DATA-046 | N | Restore with no checksum file | Refused | Ops |
| DATA-047 | S | `BACKUP_KEEP_DAYS='1;rm'` | Refused | Ops |
| DATA-048 | P | Restore into a scratch database | Every table has the same row count as live | Ops |
| DATA-049 | S | Database rules after restore | Activity log append-only triggers present; app account grants kept; app can't read `_prisma_migrations` | Ops |

### PRD §6.2 success measures (Project Plan 10.7)
| ID | Type | Measure | How it is checked | Level |
|---|---|---|---|---|
| SM-001 | P | A user goes from login to sending an email to a mailing list in under 2 minutes | Real screens from the login page: password → emailed code → Posting → choose list → subject → message → Post → popup shows "2 of 2 reached"; total < 120 s (desktop + phone) | E |
| SM-002 | P | At least 95% of emails end up in Sent | Depends on the real provider and real lists: measured after go-live from the Admin dashboard totals (Emails sent / Failed / Bounced). Sending itself is covered by SEND-*, LOAD-008 | After go-live |
| SM-003 | P | The Admin can see each user's sent count without asking anyone | Dashboard "Users at a glance" row shows the user's Sent count (1 after one posting) | E |
| SM-004 | P | The Admin can answer "what did this user do?" from the user's page | User popup › Activity shows the posting with its subject and list | E |
