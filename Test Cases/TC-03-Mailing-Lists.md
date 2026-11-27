# TC-03 — Mailing lists and addresses (PRD F11, F12, F13, §5.2)

Preconditions: signed in as user.a unless stated.

## Create, rename, delete
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| ML-001 | P | Create mailing list | Category "Java Developers" | Created; popup opens; LIST_CREATED logged | I, E |
| ML-002 | P | Many mailing lists | Create 30 | All listed with name + address count | I |
| ML-003 | N | Duplicate category (same user) | "java developers" when "Java Developers" exists | Refused "already have a mailing list with this name" (case-insensitive) | I, E |
| ML-004 | P | Same category name for different users | user.b creates "Java Developers" | Allowed | I |
| ML-005 | P | Reuse name of a deleted list | Delete "Vendors", create "Vendors" | Allowed | I |
| ML-006 | N | Empty / spaces-only name | `"   "` | 422 | I |
| ML-007 | N | Name > 100 chars | 101 chars | 422 | I |
| ML-008 | S | Script in name | `<img src=x onerror=alert(1)>` | Stored as text, rendered escaped | I, E |
| ML-009 | P | Rename | New unique name | Saved; LIST_RENAMED logged; updatedAt changes | I, E |
| ML-010 | N | Rename to existing name | — | Refused; unchanged | I |
| ML-011 | P | Delete after confirmation | Delete → confirm | Hidden from user; deletedAt/deletedBy set; LIST_DELETED logged; Admin still sees it marked Deleted | I, E |
| ML-012 | N | Cancel delete | Delete → cancel | Nothing changes | E |
| ML-013 | N | Deleted list can't be sent to | POST /api/emails with deleted list id | 404/422; nothing queued | I |
| ML-014 | N | Deleted list not in "All" | Post to All | Deleted list's addresses not included | I |
| ML-015 | S | IDOR: user.a reads user.b's list | GET /api/mailing-lists/:bId | 404 | I |
| ML-016 | S | IDOR: rename/delete other's list | PATCH/DELETE :bId | 404; unchanged | I |
| ML-017 | S | Admin tries to change a user's list | Admin PATCH /api/mailing-lists/:id | 403 (Admin is view-only) | I |
| ML-018 | N | Operate on already-deleted list | PATCH/DELETE again | 404 | I |

## Adding addresses — typed / pasted (parser)
| ID | Type | Scenario | Input | Expected | Level |
|---|---|---|---|---|---|
| ML-021 | P | One per line | `a@x.com\nb@x.com` | 2 added | U, I |
| ML-022 | P | Commas, semicolons, spaces mixed | `a@x.com, b@x.com;c@x.com ;d@x.com` | 4 added | U |
| ML-023 | P | Name form | `Kira Bell <Kira.Bell@X.com>` | email `kira.bell@x.com`, name "Kira Bell" | U |
| ML-024 | P | mailto | `mailto:Felix@X.com` | `felix@x.com` | U |
| ML-025 | P | Quotes / brackets / trailing punctuation | `"a@x.com".` `(b@x.com),` | Tidied | U |
| ML-026 | P | Upper case tidied and reported | `John@X.COM` | Saved lower case; shown "John@X.COM → john@x.com" | U, E |
| ML-027 | N | Missing TLD | `a@x` | Listed as can't be read; not added | U |
| ML-028 | N | Two addresses stuck together | `a@x.comb@y.com` | Listed back, not guessed | U |
| ML-029 | N | Double @ | `maria@@x.com` | Invalid | U |
| ML-030 | N | Dots rules | `.a@x.com`, `a.@x.com`, `a..b@x.com` | Invalid | U |
| ML-031 | N | Label starting/ending with hyphen | `a@-x.com`, `a@x-.com` | Invalid | U |
| ML-032 | N | Local part > 64 / total > 254 | Long strings | Invalid | U |
| ML-033 | N | Duplicate within the same paste | `a@x.com\nA@X.com` | 1 added, 1 reported repeated | U |
| ML-034 | N | Already in list | Existing address | Reported repeated; not added again | I |
| ML-035 | P | Re-add a removed address | Address previously removed (soft deleted) | Added again as new live row | I |
| ML-036 | P | Live count while typing | Type 3 valid + 1 bad | "Found 3 email addresses · 1 can't be read" | E |
| ML-037 | P | Summary after add | Mixed input | Shows added, tidied (original → saved), repeated, skipped | E |
| ML-038 | N | Empty input | Submit empty | Nothing added, message shown | I, E |
| ML-039 | P | ADDRESSES_ADDED logged with counts | — | Activity entry with added/skipped counts | I |
| ML-040 | S | Script in name part | `<script>x</script> <a@x.com>` | Name stored as text, rendered escaped | I, E |
| ML-041 | S | Very large paste | 200,000 addresses | Processed without timeout (batched inserts); server stays responsive | I |
| ML-042 | N | Unicode / IDN address | `user@exämple.com` | Treated as can't be read (Release 1 accepts ASCII only) | U |
| ML-043 | S | IDOR: add addresses to other's list | POST /api/mailing-lists/:bId/emails | 404 | I |

## CSV upload
| ID | Type | Scenario | Input | Expected | Level |
|---|---|---|---|---|---|
| ML-061 | P | CSV with header email,name | Sample CSV | Valid rows added with names; header row ignored | I, E |
| ML-062 | P | Quoted cells, `Name <email>` in a cell, semicolon/tab separators | — | Parsed correctly | U |
| ML-063 | P | CSV without header | — | All rows read | U |
| ML-064 | N | Bad rows | `not-an-email`, `maria@@x.com` | Listed as skipped | U, I |
| ML-065 | N | Wrong file type | `.exe`, `.png` renamed `.csv` with binary content | Refused "Upload a CSV or text file" | I |
| ML-066 | N | File > 20 MB | 21 MB file | Refused with size message; nothing added | I |
| ML-067 | N | Empty file | 0 bytes | "File is empty" | I |
| ML-068 | S | CSV formula injection on export (if any export) | `=HYPERLINK(...)` as name | Stored as text; never executed; escaped if exported | U |
| ML-069 | P | BOM / Windows line endings | UTF-8 BOM, CRLF | Parsed correctly | U |
| ML-070 | P | 100,000-row file | — | All valid added; progress/summary shown | I |
| ML-071 | S | Malformed CSV (unclosed quote) | — | Rows reported, no crash | U |

## Removing addresses and list popup
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| ML-076 | P | Remove an address | Click remove | Hidden from user; deletedAt set; ADDRESS_REMOVED logged; Admin sees it under "addresses the owner removed" | I, E |
| ML-077 | N | Removed address not sent to | Post to that list | Not a recipient | I |
| ML-078 | S | IDOR: remove address in other's list | DELETE /api/mailing-lists/:bId/emails/:x | 404 | I |
| ML-079 | N | Address id from a different list | DELETE /api/mailing-lists/:myList/emails/:otherListEmail | 404 | I |
| ML-080 | P | Bounced address shows Bounced label and stays | After bounce | Label shown; still in list | I, E |
| ML-081 | P | Filter addresses in popup | Type filter | Rows filtered | E |
| ML-082 | P | New posting button from list popup | Click | Posting page with this list pre-selected | E |
| ML-083 | P | Address count on My mailing lists | — | Counts only live (non-deleted) addresses | I |

## Added in Phase 5 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| ML-042 (updated) | N | Addresses joined to other letters/digits: `üser@x.com`, `a@x.comé`, `user@exämple.com` | Listed back as can't be read — never shortened to `ser@x.com` (regression found in Phase 5) | U |
| ML-041a | P | 200,000 addresses parsed | < 5 s | U |
| SEC-061b | S | Hostile input (100k-char lines, many "@") parsed quickly | < 500 ms (no slow regex) | U |
| ML-065 (updated) | N | File name not .csv / .txt → 422; binary content (NUL bytes) → 415 | Refused, nothing added | I, E |
| ML-066 (updated) | N | More than 20 MB of text or file | 413 "That is more than 20 MB. Split it into smaller files…"; nothing added | I |
| SEC-004a | S | Malformed list id (`nope`, `1 OR 1=1`, `../../etc`) | 404, no database detail | I |
| ML-036 (E2E) | P | Live count shows distinct valid addresses ("Found 3 … · 1 can't be read"); box cleared after adding; button enabled again when typing | As stated | E |
| UI-ACC-01 | P | "Add addresses" section heading and the text box have different accessible names ("Type or paste addresses") | As stated (regression: duplicate names) | E |
