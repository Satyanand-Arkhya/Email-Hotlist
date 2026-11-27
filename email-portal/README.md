# Arkhya Tech Email Portal — application

Requirements: `../PRD – Arkhya Tech Email Portal.docx` · Plan: `../Project Plan/PROJECT_PLAN.md` · Test cases: `../Test Cases/`

## Prerequisites

- Node.js 24 LTS or newer, pnpm 12 (`corepack enable`)
- Docker Desktop (for PostgreSQL, Redis, Mailpit and the integration tests)

## First-time set-up

```bash
pnpm install
cp .env.example .env          # then fill in every empty value (see comments in the file)
pnpm services:up              # PostgreSQL 16, Redis 8, Mailpit — bound to 127.0.0.1 only
pnpm db:migrate               # create the tables (runs as the database owner)
pnpm db:app-role              # enable the least-privilege account the app uses
pnpm db:seed                  # create the first Admin from ADMIN_* in .env (only if none exists)
pnpm dev                      # http://localhost:3000
```

Generate each secret with:
`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

The server **refuses to start** if a setting is missing, too weak or still a placeholder.

Two database accounts: `MIGRATION_DATABASE_URL` (owner, migrations only) and `DATABASE_URL` (`email_portal_app`, used by the
running app — can't change table structure or the activity log). Never point `DATABASE_URL` at the owner account.

Local services (host ports chosen so they don't clash with other projects):

| Service                  | Address                                    |
| ------------------------ | ------------------------------------------ |
| PostgreSQL               | `127.0.0.1:55432`                          |
| Redis                    | `127.0.0.1:56379`                          |
| Mailpit SMTP / web inbox | `127.0.0.1:51025` / http://127.0.0.1:58025 |

All email in development and tests goes to Mailpit — nothing reaches a real inbox. With `EMAIL_PROVIDER=simulated`, these test
domains produce each outcome: `@nonexist.test` (does not exist), `@bounce.test` (bounces), `@fail.test` (keeps failing),
`@flaky.test` (fails once), `@policy.test` (rejected as spam).

## Production

Docker images, the Compose stack with Caddy (HTTPS) and the step-by-step guide are in [`deploy/`](deploy/README.md).

## Commands

| Command                                 | What it does                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                              | Development server                                                                                                                                      |
| `pnpm worker`                           | Background sender (separate process; needed for postings to go out)                                                                                     |
| `pnpm build` / `pnpm start`             | Production build / run                                                                                                                                  |
| `pnpm typecheck`                        | TypeScript strict check                                                                                                                                 |
| `pnpm lint`                             | ESLint (Next.js + security rules), zero warnings allowed                                                                                                |
| `pnpm format` / `pnpm format:check`     | Prettier                                                                                                                                                |
| `pnpm test:unit`                        | Unit tests (Vitest)                                                                                                                                     |
| `pnpm test:int`                         | Integration tests — starts throw-away PostgreSQL, Redis and Mailpit containers                                                                          |
| `pnpm test:e2e`                         | End-to-end tests (Playwright) on a production build, in their own fresh `email_portal_e2e` database and Redis db 1; needs `.env` and `pnpm services:up` |
| `pnpm test:all`                         | Everything above — must be green before a change is merged                                                                                              |
| `pnpm test:load`                        | Load check: 50,000-address list, posting to 10,000 people (about 3 minutes); timings in `test-results/load-timings.txt`                                 |
| `bash ops/backup.sh` / `ops/restore.sh` | Database backup (with checksum) / restore into a named database — see `deploy/README.md`                                                                |
| `bash ops/backup-restore-check.sh`      | Proves backup → restore → identical data (development stack)                                                                                            |
| `bash ops/prod-smoke.sh`                | Builds and starts the production stack with throw-away secrets, checks it, removes it; `ZAP=1` adds an OWASP ZAP scan                                   |
| `pnpm audit:deps`                       | Dependency audit (fails on High / Critical)                                                                                                             |

## Test naming

Every automated test starts with its test case ID from `../Test Cases/` (for example `AUTH-024 …`), so each case can be traced to its test.

## Security notes

- Only these packages may run install scripts: Prisma, esbuild (`pnpm-workspace.yaml` → `allowBuilds`).
- Vulnerable transitive dependencies are forced to fixed versions in `pnpm-workspace.yaml` → `overrides`.
- `.env` is never committed; CI scans for leaked secrets (gitleaks) and code issues (Semgrep).
