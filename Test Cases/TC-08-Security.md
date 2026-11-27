# TC-08 — Security (cross-cutting, OWASP Top 10)

These run against every route automatically where marked "all routes" (route list generated from the app, so a new route is covered by default).

## Access control
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-001 | S | No session, all routes (except auth + webhook) | 401 | I |
| SEC-002 | S | User session on every `/api/admin/*` route | 403 | I |
| SEC-003 | S | Admin session on every User-only changing route | 403 | I |
| SEC-004 | S | IDOR matrix: user.a uses user.b's ids on every `:id` route | 404, no data, nothing changed | I |
| SEC-005 | S | Inactive user's still-valid cookie on every route | 401 | I |
| SEC-006 | S | Mass assignment: extra fields (`userId`, `role`, `deletedAt`, `status`, `from`) on every POST/PATCH | Ignored or 422; never applied | I |

## CSRF and cookies
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-011 | S | POST/PATCH/DELETE with foreign `Origin` (all changing routes) | 403 | I |
| SEC-012 | S | Missing Origin and Referer on changing route | 403 | I |
| SEC-013 | S | Cookie flags | HttpOnly, Secure, SameSite=Strict, Path=/, no Domain widening | I |
| SEC-014 | S | Session cookie not readable from JS | `document.cookie` lacks it | E |

## Injection and XSS
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-021 | S | SQL injection strings in every text input and query param | No SQL error; treated as data | I |
| SEC-022 | S | Stored XSS: payloads in names, category names, subjects, addresses, CSV names, body — viewed on every screen by User and Admin | No script runs (Playwright listens for dialogs / console) | E |
| SEC-023 | S | Reflected XSS via query params (search, filters) | Escaped | E |
| SEC-024 | S | Email header injection (name, subject) | Newlines removed/refused | I |
| SEC-025 | S | Path traversal in upload filename | `../../etc/passwd.csv` | Filename never used for file system path | I |
| SEC-026 | S | Prototype pollution in JSON body | `{"__proto__":{"isAdmin":true}}` | No effect | I |

## Headers and transport
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-031 | S | Security headers on every page | CSP (no `unsafe-eval`), HSTS, `frame-ancestors 'none'`/X-Frame-Options DENY, nosniff, Referrer-Policy strict-origin-when-cross-origin | I |
| SEC-032 | S | Clickjacking | App can't be framed | E |
| SEC-033 | S | No stack traces / framework versions in errors | 500s return generic message; `X-Powered-By` absent | I |
| SEC-034 | S | HTTP redirects to HTTPS in production | — | Manual |

## Abuse and limits
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-041 | S | Rate limits (login, verify, resend, forgot) | 429 with retry message | I |
| SEC-042 | S | Request body size limits | Oversized JSON → 413 | I |
| SEC-043 | S | Slow / huge CSV upload | Size cap enforced; server responsive | I |
| SEC-044 | S | Account enumeration | Login, forgot password give identical answers for unknown emails | I |

## Secrets, dependencies, scans
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-051 | S | App refuses to start with missing / weak secrets | Clear error, exit | U |
| SEC-052 | S | gitleaks on repo | No secrets | CI |
| SEC-053 | S | `npm audit --audit-level=high` | 0 High/Critical | CI |
| SEC-054 | S | Semgrep (OWASP + TypeScript rules) | 0 findings above Low | CI |
| SEC-055 | S | OWASP ZAP baseline scan on running app | 0 Medium+ alerts | CI (release) |
| SEC-056 | S | Logs contain no passwords, codes, tokens, session ids | Grep logs after full E2E run | I |
| SEC-057 | S | Passwords hashed with Argon2id (correct params) | Hash prefix `$argon2id$`, memory ≥ 19 MiB | U |

## Added in Phase 1 (foundation)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEC-011a–c | S | Same-site check: exact origin only; look-alike origins, other scheme/port, `null`, or `Sec-Fetch-Site: cross-site/same-site` refused | As stated | U |
| SEC-015 | S | Changing request from another site against the real server | 403/405 | E |
| SEC-018 | S | CSRF check runs before the session check | 403 even without a cookie | I |
| SEC-022a | S | Scripts injected into the server's HTML (no nonce, forged nonce, inline handler) | None run; ≥ 3 `script-src` violations | E |
| SEC-022b | S | Event-handler attribute added to the page later | Blocked (`script-src-attr`) | E |
| SEC-031b–f | S | CSP content: nonce + strict-dynamic, no unsafe-inline/eval in production, no outside URLs, upgrade-insecure-requests only on HTTPS, 128-bit random nonces | As stated | U |
| SEC-031g | S | Each page response has a CSP with a fresh nonce | Different per request | E |
| SEC-031h | S | The page's own scripts carry the nonce; no CSP errors on load | As stated | E |
| SEC-041a–c | S | Rate limits: exactly N tries then 429 + Retry-After; per-email counts ignore letter case; separate per key/limit; reset clears | As stated | I |
| SEC-041d | S | Redis down → sign-in attempts are refused (fail closed), never unlimited | Error, not allowed | I |
| SEC-058a–c | S | App database account: no access to migration history; can't create/alter/drop tables; not superuser, can't create roles/databases | Permission denied | I |
| SEC-059a–c | S | Tokens 256-bit URL-safe and unique; SHA-256/HMAC output; constant-time compare handles wrong length / empty / non-hex | As stated | U |
| SEC-060a–d | S | Client IP: behind N proxies uses the entry N from the right, ignores client-written entries; garbage → "unknown"; IPv4-mapped IPv6 normalised | As stated | U |
| SEC-061 | S | Email validator rejects hostile 10k–100k character input in < 50 ms (no ReDoS) | As stated | U |

Rate-limit settings (Project Plan 1.7): login 5 per email and 20 per IP per 15 min · code checks 30 per IP per 15 min · resend 3 per email per 10 min · forgot password 3 per email and 10 per IP per hour.
