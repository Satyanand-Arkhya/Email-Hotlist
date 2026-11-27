# TC-02 — Admin: users (PRD F3, F4, F5, F6, §4.2, §5.1)

Preconditions: signed in as Admin unless stated.

## Add user — name + email, Save & send
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| ADM-001 | P | Add user with name + email | Name "Kim Lee", email `kim@portal.test`, Save & send | User created **Active**, role USER; email in Mailpit with login email + password; confirmation shown; USER_ADDED and LOGIN_SENT logged | I, E |
| ADM-002 | P | Form has only Name and Email | Open Add user | Only 2 inputs + Save & send; no password field, no role field | E |
| ADM-003 | P | New user can log in with emailed password | Use password from Mailpit + code | Signed in to My mailing lists | E |
| ADM-004 | P | Email normalised | `  Kim.Lee@Portal.TEST ` | Saved as `kim.lee@portal.test` | I |
| ADM-005 | N | Email already used | Existing email (any case) | "This email already has an account"; nothing created; no email sent | I, E |
| ADM-006 | N | Missing name / email | Blank | Field errors; 422 | I, E |
| ADM-007 | N | Invalid email | `kim@`, `kim portal.test` | 422 | I |
| ADM-008 | N | Name too long / only spaces | 201 chars; `"   "` | 422 | I |
| ADM-009 | S | HTML/script in name | `<script>alert(1)</script>` | Stored as text; shown escaped everywhere (tables, popup, email) | I, E |
| ADM-010 | S | Header injection in name | `Kim\r\nBcc: x@evil.test` | Rejected or newline stripped; no extra headers in sent email | I |
| ADM-011 | S | Password is random and strong | Inspect generated passwords (unit) | ≥ 16 chars from crypto RNG; differs each time | U |
| ADM-012 | S | Password not stored or shown in plain | DB + API + Admin UI | Only Argon2id hash in DB; never in API response, UI or logs | I |
| ADM-013 | N | Mail send fails | Mailpit down / sender error | Nothing is saved; Admin sees "Couldn't send the login details, so the user was not added. Try again."; no USER_ADDED entry | I |
| ADM-014 | S | User (not Admin) calls POST /api/admin/users | As user.a | 403 | I |
| ADM-015 | S | Role escalation via body | Body includes `role:"ADMIN"` | Ignored; created as USER | I |

## Edit user, Active / Inactive
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| ADM-016 | P | Edit name | Change name, Save | Updated; USER_UPDATED logged | I, E |
| ADM-017 | P | Edit email | New unique email | Updated (lower case) | I |
| ADM-018 | N | Edit email to an existing one | Another user's email | Refused; unchanged | I |
| ADM-019 | P | Make Inactive | Toggle / Make Inactive | Status Inactive; their sessions deleted; USER_STATUS logged | I, E |
| ADM-020 | P | Make Active | Toggle | Can log in again | I |
| ADM-021 | N | Admin makes own account Inactive | PATCH self isActive=false | Refused (cannot lock out the only Admin) | I |
| ADM-022 | N | Edit non-existent user | Random id | 404 | I |
| ADM-023 | N | Malformed id | `abc'` | 400/404, no DB error leaked | I |
| ADM-024 | S | Admin edit changes password/role via PATCH | Body with passwordHash / role | Ignored or 422 | I |
| ADM-025 | S | User calls PATCH /api/admin/users/:id | As user.a | 403 | I |

## Users page and user popup
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| ADM-031 | P | Users table columns | Open Users | Name, email, status, mailing lists count, total emails, last active | E |
| ADM-032 | P | Search users | Type part of name/email | Filters rows; back to page 1 | E |
| ADM-033 | P | Total emails popup | Click total | Every address across the user's lists with list name | I, E |
| ADM-034 | P | Open user popup | Click row / name | Info, last active, totals (sent, people reached, failed, mailing lists), tabs Emails / Mailing lists / Failed / Bounced / Activity | E |
| ADM-035 | P | Mailing lists tab includes deleted | User has a deleted list | Shown, marked Deleted | I, E |
| ADM-036 | P | Failed tab excludes erased rows | User deleted some failed addresses | Erased rows not shown; counts match user's Status page | I |
| ADM-037 | P | Activity tab newest first | — | Ordered newest first | I, E |
| ADM-038 | N | Nothing in popup opens a second popup | Click names/numbers inside popup | Plain text; no second popup | E |
| ADM-039 | P | Sent count matches everywhere | Compare dashboard, popup, user Status | Same number | I |
| ADM-040 | N | User opens admin user popup URL/API | As user.a: GET /api/admin/users/:id | 403 | I |
| ADM-041 | P | Make Active/Inactive and Edit buttons in popup | Use them | Work as ADM-016/019 | E |

## Added in Phase 4 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| ADM-010 (updated) | S | Name containing a line break or other control character | Refused (422) — not silently rewritten | I |
| ADM-021 (updated) | N | Admin tries to change an Admin account (incl. their own) through Users | 404; unchanged (Admins aren't managed here) | I |
| ADM-031b | S | Admin accounts aren't listed; search treats `%` and `_` literally | As stated | I |
| ADM-034b | P | Emails tab: postings with status, counts and lists | As stated | I |
| ADM-019 (E2E) | P | Make Inactive asks for confirmation first; afterwards the person sees the inactive message at sign-in | As stated | E |
| SEC-022c | S | Name containing HTML shown as text in table and popup; no script runs | As stated | E |
