# TC-04 — Posting, sending, worker, bounces (PRD F14, F16, §5.3, §9)

Preconditions: signed in as user.a with lists L1 (a@x.com, b@x.com, dup@x.com), L2 (dup@x.com, c@bounce.test, d@nonexist.test, e@fail.test).

## Posting page
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| POST-001 | P | From email ID and From name | Open Posting | Filled with user.a's email and name; read-only | E |
| POST-002 | S | From can't be changed via DOM or API | Edit field in DevTools; send `from` in body | Ignored; email sent from user.a | I, E |
| POST-003 | P | Pick one list | L1 | Recipient count 3 | E |
| POST-004 | P | Pick several | L1 + L2 | Count 6 (dup counted once) | U, E |
| POST-005 | P | All mailing lists | Tick All | All live lists ticked and locked; count of unique live addresses | E |
| POST-006 | N | No list picked | Post | "Pick at least one mailing list"; nothing sent | I, E |
| POST-007 | N | Empty subject | — | Error | I, E |
| POST-008 | N | Empty message | — | Error | I, E |
| POST-009 | N | Subject > 200 chars | — | 422 | I |
| POST-010 | S | Subject header injection | `Hi\r\nBcc: evil@x.test` | Rejected or newlines removed; no extra header | I |
| POST-011 | P | Formatting toolbar | Font, size, bold, italic, underline, strike, colour, highlight, align, lists, link, clear | Each applies and is kept after sending | E |
| POST-012 | P | List with zero live addresses | Empty list only | "No one to send to"; nothing sent | I |

## Send API and HTML safety
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| POST-021 | P | Send to L1 + L2 | POST /api/emails | One Email row, recipientCount 6, 6 PENDING recipients, EmailMailingList rows for L1 and L2; EMAIL_SENT logged | I |
| POST-022 | P | Duplicate removed across lists | — | dup@x.com gets one email | I |
| POST-023 | P | Each recipient gets own copy | Inspect Mailpit | One `To` per message; no other addresses visible; no Cc/Bcc lists | I |
| POST-024 | P | HTML + plain-text parts | Inspect message | multipart/alternative with both | I |
| POST-025 | S | `<script>` in body | — | Removed on save and on display | U, I |
| POST-026 | S | Event handlers | `<b onclick=…>`, `<p onmouseover=…>` | Attributes removed | U |
| POST-027 | S | `javascript:` / `data:` links | `<a href="javascript:alert(1)">` | Link removed/neutralised; only http/https/mailto kept | U |
| POST-028 | S | Images, iframes, forms, style tags, svg | — | Removed | U |
| POST-029 | S | CSS expression / url() in style | `style="background:url(javascript:…)"` | Only whitelisted CSS properties with safe values kept | U |
| POST-030 | S | Mutation XSS payloads (DOMPurify test set) | Known payloads | Neutralised on display | U |
| POST-031 | S | IDOR: send to another user's list | mailingListIds include user.b's list | 404/422; nothing queued | I |
| POST-032 | S | Admin tries to send | Admin POST /api/emails | 403 | I |
| POST-033 | N | Unknown list id / malformed id | — | 422; nothing queued | I |
| POST-034 | N | sendToAll=true with ids | Both given | 422 (send either chosen lists or All, not both); nothing queued | I |
| POST-035 | P | Large posting continues after leaving page | 10,000 recipients, navigate away | Worker finishes; statuses updated | I |
| POST-036 | N | Body > 1 MB | — | 413/422 | I |

## After Post
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| POST-046 | P | Redirect to Status › Sent | Click Post | Status page, Sent tab, new posting's popup open showing progress | E |
| POST-047 | P | Progress updates live | — | Counts move from waiting to delivered/bounced/failed | E |
| POST-048 | P | Toast on completion | — | Delivered count; bounced count note | E |

## Worker and sender
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| SEND-001 | P | Normal address delivered | a@x.com | Status SENT, sentAt set | I |
| SEND-002 | P | Bounced address | c@bounce.test | Recipient BOUNCED; address stays in list with bouncedAt + reason; RemovedEmail row; AUTO_BOUNCED logged | I |
| SEND-003 | P | Not-found address | d@nonexist.test | BOUNCED with reason NOT_FOUND; same as SEND-002 | I |
| SEND-004 | P | Temporary failure retried | e@fail.test fails once then succeeds | Retried with back-off; SENT | I |
| SEND-005 | N | Permanent failure after retries | e@fail.test always fails | FAILED with error text | I |
| SEND-006 | P | Bounced address included in later postings | Send again to L2 | c@bounce.test is a recipient again (until user removes it) | I |
| SEND-007 | N | Worker crash mid-send | Kill worker, restart | Resumes; no recipient emailed twice; none left PENDING forever | I |
| SEND-008 | N | Sender totally down | All sends fail | Posting status Failed (nobody reached) | I |
| SEND-009 | P | Provider selected by EMAIL_PROVIDER | smtp / simulated | Correct adapter used | U |
| SEND-010 | N | Missing EMAIL_PROVIDER / unknown value | — | App refuses to start with clear message | U |

## Bounce webhook
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| SEND-021 | P | Correctly signed bounce report | Simulated provider event | Recipient BOUNCED; address marked Bounced (not removed) | I |
| SEND-022 | S | Unsigned report | No signature | 401; nothing changed | I |
| SEND-023 | S | Wrong signature | Forged | 401; nothing changed | I |
| SEND-024 | S | Replayed / old event | Same event id twice, or signature dated > 5 min before or after now | Second ignored / refused (401) | I |
| SEND-025 | N | Unknown message id | Valid signature, unknown id | 200 ignored (no crash, no info leak) | I |
| SEND-026 | N | Malformed JSON or wrong shape (even if signed) / body over 256 KB | 401 / 413 | I |
| SEND-027 | S | Webhook not reachable with user session only | Call with cookie, no signature | 401 | I |

## Production provider (blocked until API is provided)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEND-PROD-001 | P | Send through production adapter to a test inbox | Delivered | Manual |
| SEND-PROD-002 | P | Real bounce event reaches webhook | Marked Bounced | Manual |
| SEND-PROD-003 | S | Real signature verification rejects forged event | 401 | I |

## Added in Phase 3 (automated)
Test outcomes come from the simulated provider (development/tests only): `*@nonexist.test` rejected as not existing · `*@bounce.test` accepted then bounced · `*@fail.test` always temporary failure · `*@flaky.test` fails once then delivered · `*@policy.test` rejected as spam.

| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEND-007b | S | Already processed recipient queued again; claim taken < 10 min ago; abandoned claim > 10 min | Not resent; skipped; taken over and sent | I |
| SEND-008b | P | Nobody reached (spam rejection + non-existent) | Posting counts as Failed | I |
| SEND-011 | N | Permanent rejection (spam) | Failed at once with reason, not retried | I |
| SEND-012 | S | Same recipients queued twice at once | Each email sent once | I |
| SEND-013 | P | Recipient saved but never queued | Safety net (every 5 min) queues it; delivered | I |
| SEND-014 | P | SMTP 550 5.1.1 "user unknown" | Bounced, reason "does not exist" | U |
| SEND-015 | N | Other 5xx → permanent; 4xx / timeouts / connection / login errors → retried | As stated | U |
| SEND-016 | S | Error text shown to users never echoes the mail server's raw reply | Friendly fixed messages | U |
| SEND-017 | S | Worker started with bad settings | Clear message naming the settings, exit code 1 | Manual |
| DATA-013a–c | P | Posting status rule: Sent if anyone reached; Sending while anyone waits; Failed if nobody got it (also after all failed rows are deleted) | As stated | U |
| STAT-002 | P | Summary text, e.g. "5 of 10 reached · 5 failed" | As stated | U |
| POST-010a | S | Subject always one line; sender name with line breaks can't add headers (no Bcc) | As stated | U, I |

## Added in Phase 6 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| POST-011a / POST-011b | P | Allowed formatting survives both cleanings (server and display): bold, italic, underline, strike, colours, highlight, size, font, alignment, lists, links | As stated | U |
| POST-026b | P | Old tags normalised (b → strong, i → em, strike/del → s); unknown tags keep their text | As stated | U |
| POST-029a | S | Only allowed CSS properties/values survive (no position, behavior, url(), parentheses in fonts) | As stated | U |
| POST-024a | P | Plain-text version: readable, bullets, link addresses | As stated | U |
| POST-008a | N | Message with no visible text (empty paragraphs, only a script) | "Write a message." | U, I |
| SEC-063 | S | Very large message cleaned quickly | < 5 s | U |
| POST-030 (display) | S | Mutation-XSS / entity-encoded / CSS-url payloads neutralised by the display cleaner (DOMPurify) | As stated | U (jsdom) |
| POST-027b | S | `javascript:` link refused in the editor with a message; https link accepted | As stated | E |
| POST-025b | S | Pasting `<img onerror>`, `javascript:` link and `<script>` into the editor: nothing runs, nothing unsafe saved, bold kept | As stated | E |
| POST-012b | N | User with no mailing lists: told to create one; Post disabled | As stated | E |
| ML-082b | S | `?list=` preselects only the user's own list; someone else's id is ignored | As stated | E |
| SEC-031i | S | Editor works under the strict CSP (Tiptap style injection off, CSS in our stylesheet) | No CSP violations | E |
| POST-037 | P | Live recipient count route: one list, several (duplicates once), All, none; other's list 404; bad id 422 | As stated | I |

## Added in Phase 10 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEND-002 (updated) | P | Accepted and bounced in the same provider reply | Send details (sent at, message id) and Bounced saved in **one** step — never seen as Delivered in between (regression: Status could show "Delivered 3" and stop refreshing) | I, E |
| SEND-002b | N | Accepted-and-bounced for a recipient that is no longer waiting (e.g. already Failed) | Nothing changes; no Bounced row | I |

## Load check (Project Plan 10.3) — `pnpm test:load` (CI job "integration")
Real route handlers and database. Timings are saved to `test-results/load-timings.txt`; first recorded run 27 Nov 2026 in brackets.
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| LOAD-001 | P | Paste 50,000 addresses into one list | All added, < 30 s (6.3 s) | L |
| LOAD-002 | N | Add the same 50,000 again (CSV) | 0 added, 50,000 repeats counted, report capped at 500, < 30 s (0.4 s) | L |
| LOAD-003 | P | 50,000-address list: first / middle / last page (500 rows), each sort, search with 1 / all / no matches | Each < 1 s (13–103 ms) | L |
| LOAD-004 | P | My mailing lists; "This will go to N people" for 50,000 | < 1 s (14 ms, 19 ms) | L |
| LOAD-005 | P | Post to 10,000 people | Saved + 10,000 jobs queued, < 15 s (0.9 s) | L |
| LOAD-006 | P | Status list, posting popup counts, recipients pages / filter / search with 10,000 recipients | Each < 1 s (9–33 ms) | L |
| LOAD-007 | P | Admin dashboard, users, all lists, all emails | Each < 1 s (12–31 ms) | L |
| LOAD-008 | P | Worker sends all 10,000 | All Sent, each exactly one attempt (153 s at 65/s with a 100/s limit) | L |

## Added 27 Nov 2026 — sending address alerts@arkhyatech.com (PRD §5.3, risk R7)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| POST-001 / POST-002 (updated) | P | Posting page sender fields | From name = user's name; From email ID = portal address (alerts@arkhyatech.com in production); Replies go to = user's own email; all read-only | E |
| SEND-001 (updated) | P | Delivered posting headers | From = "User name <sending address>"; Reply-To = user's email; only the recipient in To; no Cc/Bcc | I |
| SEND-001b | S | User name `Evil, "Boss" <attacker@evil.example>` | Shown only as the From name text; From address stays the portal's; Reply-To stays the user; no extra recipients | I |
| SEND-030 | P | Setting `Name <address>` or a bare address | Read correctly, address lower-cased | U |
| SEND-031 | S | Setting with line breaks / `Bcc:`, two addresses, commas, quotes, an address as the name, missing `>`, bad address, name over 100 chars | Refused (app won't start) | U |
| SEND-032 | P | Test/documentation domains (.test, .example, example.com/.net/.org, .local, .localhost, .invalid) recognised; real domains not | As stated | U |
| SEC-051r | P | Production with `Arkhya Tech Email Portal <alerts@arkhyatech.com>` | Accepted | U |
| SEC-051s | S | Production on a public address with a test or example sending domain | Refused: MAIL_SYSTEM_FROM | U |
| SEC-051t | N | Malformed sending address in any environment | Refused | U |
| SEC-051u | S | Error for a bad sending address | Names the setting, never repeats the value | U |

## Added 27 Nov 2026 — Microsoft 365 sending and test mode (Project Plan 10.5)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| SEND-040 | P | Test list reads addresses and @domains (any case, spacing) | Read correctly | U |
| SEND-041 | S | Other people, sub-domains, look-alike domains (`approved.test.evil.com`) | Not allowed | U |
| SEND-042 | N | Bad entry, empty, `;`-separated, more than 50 entries | Setting refused | U |
| SEND-043 | S | Second guard: an address off the test list reaches the sender anyway | Not sent; Failed "Not sent: test mode allows only addresses on the test list."; nothing in the mailbox | I |
| SEND-044 | P | Approved address in test mode | Sent normally | I |
| SEND-050 | P | Microsoft token request | POST to login.microsoftonline.com/<tenant>/oauth2/v2.0/token with client credentials and scope outlook.office365.com/.default; no redirects followed | U |
| SEND-051 | P | Token reuse | Reused until 5 min before expiry, then renewed | U |
| SEND-052 | P | Renew after refusal; many sends at once | Forced new token; one request for many sends | U |
| SEND-053 | S | Microsoft refuses (invalid_client) with the secret echoed in its reply | Error names only the short code; never the secret or raw reply | U |
| SEND-054 | N | No token in reply, not JSON, script in error code, network down | Refused safely; nothing odd shown | U |
| SEND-055 | N | Failure then success | Next send tries again | U |
| POST-060 | P | Test mode: 4 approved people (addresses or approved domain) | Posted, 4 queued | I |
| POST-061 | N | Test mode: 5 people with a limit of 4 | 422 "Test mode: a posting can go to at most 4 people; this one would go to 5."; nothing saved or queued | I |
| POST-062 | S | Test mode: an outsider and a look-alike domain in the list | 422 naming them; nothing saved or queued | I |
| POST-063 | P | Duplicates across lists | Counted once (4, allowed) | I |
| SEC-060 | P | OAuth settings (tenant ID or domain), also production on 587 | Accepted | U |
| SEC-061 | S | OAuth: missing mailbox; tenant `evil.com/x?`, `../common`, spaces, `#`; bad client ID; short secret; local host; unknown sign-in type | Refused | U |
| SEC-062 | S | Password sign-in without password; production remote server without sign-in; port 25 without TLS; 465 with TLS | Refused, refused, refused, accepted | U |
| SEC-063 | N | Per-minute rate 0/-1/2.5/abc/60001; bad allowlist; max recipients 0/-4/x | Refused | U |
| SEC-064 | S | Errors for bad Microsoft settings | Never repeat the client secret | U |
| INFRA-115 (updated) | S | Smoke: mailbox like Microsoft 365 (STARTTLS 587 + sign-in) | Works with trusted CA + right password; refused with unknown certificate or wrong password | Ops |
| MAIL-001 | P | `pnpm mail:test <address>` | One email sent with the real settings, plain result; invalid address → usage, exit 2; address off the test list → refused | Manual (recorded with Mailpit 27 Nov 2026; repeat with Microsoft 365) |
| MAIL-002 | P | Real Microsoft 365 test: 3–4 approved addresses | Arrive from "Name <alerts@arkhyatech.com>", Reply goes to the user, Status shows Delivered | Manual (after tenant set-up) |
