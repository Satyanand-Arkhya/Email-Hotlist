# TC-07 — Layout, tables, popups (PRD §4.1, §5.5)

## Layout
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-001 | P | Top bar | White bar, Arkhya Tech logo + "Arkhya Tech Email Portal" left, avatar initials right | E |
| UI-002 | P | Account menu | Name, email, role, Log out; closes on outside click / Escape | E |
| UI-003 | P | Side menu by role | Admin: Dashboard, Users, Mailing lists, Status. User: My mailing lists, Posting, Status | E |
| UI-004 | N | User can't reach Admin pages | User opens `/admin/...` | Redirect to own home; API 403 | E |
| UI-005 | P | Top bar and side menu fixed; only content scrolls | — | E |
| UI-006 | P | Narrow screen | Side menu becomes row under top bar; toolbars wrap; popups full screen | E |
| UI-007 | P | Toolbar on title row | Search/filters/main button right of title; main button last | E |
| UI-008 | P | Sign-in screens layout | Logo + illustration left, form right; tagline "Engineering & Talent, Together." | E |

## Sorting (server-side)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-021 | P | Click heading → ascending, again → descending, arrow shown | — | E |
| UI-022 | P | Dates sort by date, numbers by value | e.g. 9 < 10 | I |
| UI-023 | N | Button-only columns not sortable | — | E |
| UI-024 | P | Sort kept across tabs/filters on same page; reset on another page | — | E |
| UI-025 | S | Sort by unknown column | `?sort=passwordHash` / `?sort=1;DROP` | 422; never sorts by non-whitelisted column | I |
| UI-026 | N | Bad order value | `?order=sideways` | 422 | I |

## Pages
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-031 | P | 10 rows by default; "Showing 1–10 of N"; Previous/Next | — | E |
| UI-032 | P | Rows per page 5 / 10 / 20 / Custom (1–500) | Applies to every table; kept until log out; back to page 1 | E |
| UI-033 | N | Custom 0, 501, -1, 2.5, "abc" | Refused / clamped with message | U, E |
| UI-034 | N | API pageSize 0 / 501 / text | 422 | I |
| UI-035 | N | API page beyond last | Empty list with correct total (or last page) | I |
| UI-036 | P | Long lists show first, last, around current with "…" | — | U, E |
| UI-037 | P | Sorting or searching returns to page 1 | — | E |
| UI-038 | P | 50,000-address list pages quickly | Page load < 1 s from DB | I |

## Popups
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-041 | P | Only one popup at a time | Opening another replaces it | E |
| UI-042 | N | No popup inside popup | Items inside are plain text | E |
| UI-043 | P | Close by Escape, close button, outside click | — | E |
| UI-044 | P | Page keeps tab, filters, scroll after closing | — | E |
| UI-045 | P | Focus moves into popup and back | Keyboard accessible | E |
| UI-046 | N | Role-restricted popups | User can't open user / admin-list / number popups | E |

## Added in Phase 2 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-004b | N | A User opens an Admin page | Redirected to My mailing lists | E |
| UI-006 (ADMIN / USER) | P | Signed-in pages on a phone are never wider than the screen; the account menu opens (regression: the Admin menu row once widened the page) | No horizontal page scroll; menu opens | E |
| UI-043 (updated) | P | Popup closes with Escape and the close button; on wider screens also with a click outside (phones: popup fills the screen, so there is no outside) | As stated | E |
| UI-006b | P | On phones a popup fills the screen | Popup size = screen size | E |
| UI-037b | N | Regression: opening a page then clicking page 2 within 300 ms was bounced back to page 1 by the search debounce | Stays on page 2 | E |

## Added in Phase 9 — accessibility and layout (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| A11Y-001 | P | Sign in, sign-in code, forgot password, set password: no WCAG 2.1 A/AA violations (axe-core) | 0 violations | E |
| A11Y-002 | P | My mailing lists, list popup, New mailing list popup, Posting, Status (Sent / Failed / Bounced): no violations | 0 violations | E |
| A11Y-003 | P | Dashboard, number popup, Users, user popup, Add user, Admin mailing lists + popup, Admin Status + email popup: no violations | 0 violations | E |
| A11Y-004 | P | Text contrast ≥ 4.5:1 for pills (regression: green and amber pills were ~4.3:1) | As stated | E |
| A11Y-005 | P | Every control's accessible name includes its visible text (regression: avatar "PR", dashboard tiles, formatted numbers) | As stated | E |
| UI-005 | P | Top bar and side menu stay in place; only the content scrolls; the window itself never scrolls (desktop) | As stated | E |
| UI-045 | P | Rows open with Enter; focus moves into the popup, stays inside on Tab, returns to the row on Escape (regression: focus was lost) | As stated | E |
| UI-046b | P | Keyboard only: open a list, add an address, post, land on Status with the popup | As stated | E |
| UI-001 / UI-007 | P | Top bar: logo, product name, avatar initials; search before the main button on the title row (same row on wide screens) | As stated | E |

## Added 27 Nov 2026 — prototype look (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| A11Y-006 | P | Dark mode (device setting): My mailing lists, Posting, Status, Dashboard, user popup | No WCAG 2.1 AA violations | E |
| A11Y-004 (updated) | P | Orange text on pale orange (avatar initials, Sending pill, active editor button) | Deeper orange #9a3412; ≥ 4.5:1 (regression: the prototype's #c2410c on #fceadf failed) | E |
| UI-007 (updated) | P | Title row with a one-line explanation under the title | Search and main button stay on the title row at 1280px (regression: a long subtitle pushed them to a second line) | E |
| UI-047 | P | Tabs show how many items each holds (Status, Admin Status, user popup, Admin mailing-list popup) | e.g. "Emails 3", "Mailing lists 0" | E |
| UI-048 | P | Posting: message on the left; lists, "This posting will go to N people" and Post on the right; 0 when nothing is picked | As stated | Manual (screenshots 27 Nov 2026); counts text E (POST-003) |
| UI-049 | P | Sent-email popup: clickable count tiles keep their text "label + number" (hint text is decoration only) | e.g. tile text "Waiting0" | E |
| DASH-002 (updated) | P | Dashboard totals and their detail lines match the database | users, activeUsers, mailingLists, addresses, emailsSent, peopleReached, failedAddresses, postingsWithFailures, bouncedAddresses | I |

## Added 27 Nov 2026 — Appearance: Light / Dark / Auto (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| UI-050 | P | Light device, pick Dark in the account menu; reload | Dark at once; still dark after reload, drawn dark by the server; Dark is ticked | U, E |
| UI-051 | P | Dark device: pick Light, reload; then pick Auto | Light overrides the device and is kept; Auto follows the device again | E |
| UI-052 | S | Tampered cookie (`dark"><img src=x onerror=…>`, `DARK`, `blue`, very long) | Treated as Auto; nothing from it reaches the page | U, E |
| UI-053 | P | Choice is per browser | Another browser of the same user keeps its own look | E |
| A11Y-007 | P | Dark picked by hand: Dashboard, and the account menu open | No WCAG 2.1 AA violations (regression: the open menu hid the page from screen readers while its buttons stayed focusable) | E |
