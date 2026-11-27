# TC-05 — User Status page (PRD F15, F16, §5.3)

Preconditions: user.a has postings: P1 (10 recipients: 5 SENT, 5 FAILED), P2 (5 recipients all FAILED), P3 (still sending), P4 (3 SENT, 2 BOUNCED).

## Sent tab
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| STAT-001 | P | Sent lists postings that reached ≥ 1 person | P1, P3, P4 shown; P2 not shown | I, E |
| STAT-002 | P | Partial failure text | P1 shows "5 of 10 reached · 5 failed" | E |
| STAT-003 | P | Still sending shows progress | P3 shows Sending with progress | E |
| STAT-004 | P | Columns | Subject, mailing lists, date and time, status | E |
| STAT-005 | P | Click posting opens popup | Formatted message, lists, each recipient with status/error, counts | E |
| STAT-006 | P | Popup counts filter recipients | Click "Bounced" count | Only bounced recipients listed | E |
| STAT-007 | N | No New posting button on Status | — | Absent | E |
| STAT-008 | S | Open another user's posting | GET /api/emails/:bPosting | 404 | I |
| STAT-009 | S | Message shown sanitised | Posting body with stored payload (inserted directly in DB) | Rendered without executing script | E |

## Failed tab — one row per failed address
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| STAT-021 | P | Rows | P1 adds 5 rows, P2 adds 5 rows (10 total) | I, E |
| STAT-022 | P | Columns | Checkbox, email, mailing list, reason, date, subject | E |
| STAT-023 | P | P2 status on Admin and user is Failed | Nobody reached | I |

## Failed tab — permanent delete
| ID | Type | Scenario | Steps | Expected | Level |
|---|---|---|---|---|---|
| STAT-026 | P | Delete selected rows | Tick 2, Delete selected, confirm | The 2 EmailRecipient rows are **erased from the database**; gone from the user's Failed tab **and** the Admin's; FAILED_DELETED logged with addresses + posting | I, E |
| STAT-027 | N | Delete button disabled with nothing ticked | — | Disabled | E |
| STAT-028 | N | Cancel the confirmation | Tick, Delete, Cancel | Nothing deleted | E |
| STAT-029 | P | Select-all ticks every row on all pages | 25 rows, page size 10, tick heading box | All 25 selected; delete erases 25 | E |
| STAT-030 | P | Ticking never opens popup | Click checkbox | No popup | E |
| STAT-031 | P | Totals stay honest after delete | Delete all 5 failed of P1 | P1 still "5 of 10 reached" (recipientCount kept); Failed count for user drops by 5 on every screen | I |
| STAT-032 | P | Fully failed posting after deleting all its rows | Delete P2's 5 rows | P2 still counts as Failed posting; "0 of 5 reached"; no rows on Failed tab | I |
| STAT-033 | S | Delete another user's failed rows | Include user.b's recipient id | **Nothing** deleted (whole request refused, 404/422) | I |
| STAT-034 | S | Delete a SENT / BOUNCED / PENDING recipient via API | Ids of non-FAILED rows | Refused; nothing deleted | I |
| STAT-035 | N | Empty ids / malformed ids / > 10,000 ids | — | 422 | I |
| STAT-036 | N | Already-deleted ids | Repeat delete | 404/422; no error leak | I |
| STAT-037 | S | Admin calls DELETE /api/emails | Admin | 403 | I |
| STAT-038 | S | CSRF on delete | Foreign Origin | 403 | I |
| STAT-039 | P | Activity entry survives | After delete | FAILED_DELETED still visible in Admin's Activity tab | I |

## Bounced tab
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| STAT-046 | P | Rows | One row per bounced address per posting (P4 → 2 rows) | I, E |
| STAT-047 | P | Columns | Address, mailing list it is in, reason (bounced / does not exist), date, subject link | E |
| STAT-048 | P | Subject link opens posting popup | — | Popup opens | E |
| STAT-049 | P | Address stays in list, marked Bounced | Open list | Bounced label | E |
| STAT-050 | N | Bounced rows have no delete | — | No checkboxes on Bounced tab | E |

## Same numbers everywhere (§5.3)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| STAT-055 | P | Compare user Status, Admin dashboard, Admin user popup, Admin Status for user.a | Sent / Failed / Bounced counts identical (before and after a delete) | I |

## Added in Phase 7 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| STAT-008b | S | Another user's posting opened from the address bar (`/status?posting=<id>`) | "That email was not found." | E |
| STAT-029 (updated) | P | Heading box selects every failed address on all pages; delete sends `{ all: true }` | 12 of 12 deleted across 2 pages | I, E |
| STAT-035 (updated) | N | Delete body: empty ids, malformed ids, > 10,000 ids, both ids and all, or nothing | 422 | I |
| STAT-036 (updated) | N | Deleting the same (already erased) ids again | 404, nothing else touched | I |
| STAT-009 | S | Message planted directly in the database with `<img onerror>`, `javascript:` link, `<svg onload>` | Shown cleaned; nothing runs | E |
| POST-046 / POST-047 | P | After Post: Status opens with the posting's popup; counts move from Waiting to Delivered / Bounced / Failed while the worker sends | As stated (worker runs during E2E) | E |
| STAT-006 (E2E) | P | Clicking a count (e.g. Bounced) shows only those recipients | As stated | E |
