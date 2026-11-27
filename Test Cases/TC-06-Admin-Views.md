# TC-06 — Admin views (PRD F7, F8, F9, F10)

Preconditions: signed in as Admin; seeded data for several users, including a deleted list, bounced and failed addresses.

## Dashboard
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| DASH-001 | P | Admin lands on Dashboard after login | Dashboard shown | E |
| DASH-002 | P | Five totals | Users, mailing lists, emails sent (Sent postings only), failed addresses, bounced addresses — match DB | I |
| DASH-003 | P | Each total opens list popup | Matching items, with search and sort; rows don't open another popup | E |
| DASH-004 | P | Users at a glance | Status, mailing lists, sent, failed addresses, last active; each number opens popup | E |
| DASH-005 | P | Needs attention | Postings nobody received; inactive users | I, E |
| DASH-006 | P | Last active from activity log | Newest activity by the user | I |
| DASH-007 | S | User calls /api/admin/dashboard | 403 | I |
| DASH-008 | P | Erased failed rows not counted | After STAT-026 | Failed total drops | I |

## Admin Mailing lists
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| AML-001 | P | Every user's lists | Category, owner, total emails, created, last changed | I, E |
| AML-002 | P | Deleted lists shown, marked Deleted | — | I, E |
| AML-003 | P | Filter by user; search | Works; back to page 1 | E |
| AML-004 | P | Open list popup | Owner, Deleted note if deleted, addresses (Bounced labels, filter), emails sent to it, removed addresses with dates | I, E |
| AML-005 | N | Popup is view-only | No add/remove/rename/delete controls; API mutations by Admin → 403 | I, E |
| AML-006 | N | Unknown list id | 404 | I |
| AML-007 | S | User calls /api/admin/mailing-lists | 403 | I |

## Admin Status
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| AST-001 | P | All tab | Every posting from every user | I, E |
| AST-002 | P | Sent tab | Postings reaching ≥ 1 or still sending | I |
| AST-003 | P | Failed tab | One row per failed address, with user; erased rows absent | I |
| AST-004 | P | Bounced tab | Address, user, list, reason, date, subject | I |
| AST-005 | P | User filter applies to all tabs | — | I, E |
| AST-006 | P | Email popup | Subject, sender, date, status, counts (clickable filter), message, lists, recipients with status and error | E |
| AST-007 | N | Invalid status value | `?status=foo` | 422 | I |
| AST-008 | N | Invalid userId | Random / malformed | Empty result or 422; no error leak | I |
| AST-009 | S | User calls /api/admin/emails | 403 | I |

## Activity log
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| ACT-001 | P | Every action logged | Each action in PRD §8 list produces one entry with actor, subject user, action, details, time | I |
| ACT-002 | P | Activity tab newest first, paged | — | I, E |
| ACT-003 | N | No separate Activity page/menu item | Side menu | Absent | E |
| ACT-004 | S | Log can't be changed or deleted by the app | Attempt UPDATE/DELETE on ActivityLog with app DB role | Database refuses | I |
| ACT-005 | S | No API to edit/delete log | PATCH/DELETE any activity route | 404/405 | I |
| ACT-006 | S | No secrets in log details | Passwords, codes, tokens | Never present | I |
| ACT-007 | P | System actions show "System" | AUTO_BOUNCED, LOGIN_CODE_SENT | Actor = System | E |

## Added in Phase 8 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| DASH-002 (detail) | P | Totals equal independent counts; a posting nobody received is not in "Emails sent" | As stated | I |
| DASH-003 (E2E) | P | Each of the five totals opens a popup listing its items; only one popup; rows are plain text | As stated | E |
| DASH-004 (E2E) | P | Users at a glance: search; a user's Failed / Sent counts open their lists; the row opens the user | As stated | E |
| DASH-004b | P | Users list includes sent and failed counts; sortable by them | As stated | I |
| AML-003b | P | User filter has a "Find user" search, so any user can be chosen however many users exist (regression: the first version only offered 500) | As stated | E |
| AML-004b | P | A deleted list still opens with its addresses and a note: Deleted by <owner> on <date> | As stated | I, E |
| AML-005 (E2E) | S | The Admin list popup has none of the owner's editing controls (Rename, Delete, Remove …, Add addresses, Upload a file, New posting) | As stated | E |
| AST-006 (E2E) | P | Admin email popup shows "From <name> <email>", the message, and no Delete/Resend | As stated | E |
| UI-004c | N | A User opening /admin/dashboard, /admin/mailing-lists or /admin/status is sent to My mailing lists | As stated | E |
