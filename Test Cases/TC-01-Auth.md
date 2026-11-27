# TC-01 — Login, sign-in code, sessions, password (PRD F1, F2, F4, §5.1)

Preconditions unless stated: seeded Admin and users; Mailpit empty; rate-limit counters reset.

## Login — step 1 (email + password)
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| AUTH-001 | P | Admin correct email + password | Submit login | Moves to "Enter your sign-in code"; code email in Mailpit; **no session cookie yet** | I, E |
| AUTH-002 | P | User correct email + password | Submit login | Same as AUTH-001 for the User | I, E |
| AUTH-003 | P | Email in mixed case / with spaces | `  User.A@Portal.TEST ` | Treated as `user.a@portal.test`; moves to code step | I |
| AUTH-004 | N | Wrong password | Correct email, wrong password | Generic "Email or password is incorrect"; no code emailed | I, E |
| AUTH-005 | N | Unknown email | `nobody@portal.test` | **Same** message and same status code as AUTH-004; no email sent | I |
| AUTH-006 | N | Empty email / empty password | Submit blank fields | Field errors; API returns 422; nothing emailed | I, E |
| AUTH-007 | N | Malformed email | `abc`, `a@b`, `a@@b.com` | 422 validation error | I |
| AUTH-008 | N | Over-long input | 10,000-char email / password | 422, no crash, no hashing of huge input | I |
| AUTH-009 | N | Inactive user, correct password | `user.c` | "Your account is inactive. Ask your admin…"; no code emailed | I, E |
| AUTH-010 | S | Timing does not reveal accounts | Measure unknown-email vs wrong-password response times | Within the same range (dummy hash for unknown email) | I |
| AUTH-011 | S | Rate limit per email | 6+ wrong passwords quickly for one email | 429 "Too many attempts…"; later correct password also refused until window ends | I |
| AUTH-012 | S | Rate limit per IP | Many emails from one IP | 429 after the limit | I |
| AUTH-013 | S | SQL / NoSQL injection in email | `' OR 1=1 --`, `{"$ne":null}` | 422; no login; no DB error leaked | I |
| AUTH-014 | N | Wrong content type / extra fields | JSON with `role:"ADMIN"` | Extra fields ignored/refused; never changes role | I |
| AUTH-015 | N | GET instead of POST | `GET /api/auth/login` | 405 | I |
| AUTH-016 | S | Password field never returned or logged | Inspect response + server log | No password or hash anywhere | I |
| AUTH-017 | P | Show/hide password eye button | Click eye | Toggles visibility | E |
| AUTH-018 | S | Cross-site login POST | Request with foreign `Origin` | 403 | I |

## Sign-in code (OTP) — step 2
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| AUTH-021 | P | Correct code | Enter code from Mailpit | Session cookie set (httpOnly, Secure, SameSite=Strict); Admin → Dashboard, User → My mailing lists | I, E |
| AUTH-022 | P | Code screen shows target address | After step 1 | Shows the email the code went to | E |
| AUTH-023 | N | Wrong code | `000000` (not the code) | "Wrong code. N tries left."; no session | I, E |
| AUTH-024 | N | 5 wrong codes | 5 wrong tries | Code stops working; back to sign-in screen; 6th try (even correct code) refused | I, E |
| AUTH-025 | N | Expired code | Advance clock 10 min + 1 s | "Code expired"; no session | I |
| AUTH-026 | N | Code used twice | Use same correct code again in new pending sign-in | Refused | I |
| AUTH-027 | P | Resend code | Click Resend | New code emailed; old code refused; new code works | I, E |
| AUTH-028 | N | Old code after resend | Enter first code | Refused | I |
| AUTH-029 | N | Non-numeric / wrong length | `abc123`, `12345`, `1234567` | 422 | I |
| AUTH-030 | N | Verify without step 1 | Call verify-code with no pending sign-in | 401; no session | I |
| AUTH-031 | N | User made Inactive between step 1 and 2 | Admin deactivates, then correct code | Refused "account is inactive" | I |
| AUTH-032 | S | Code stored hashed | Read LoginCode row | Only `codeHash`; plain code not in DB or logs | I |
| AUTH-033 | S | Code is random | Generate 10,000 codes | Uniform 6 digits incl. leading zeros; uses crypto RNG | U |
| AUTH-034 | S | Rate limit on verify / resend | Rapid resend clicks | 429 after limit; inbox not flooded | I |
| AUTH-035 | S | Pending sign-in of user A used to sign in as B | Swap pending cookie / userId | Refused | I |
| AUTH-036 | P | Each code sent is logged | Complete login | Activity: LOGIN_CODE_SENT then LOGIN | I |
| AUTH-037 | P | Back to sign in link | Click | Returns to login; pending sign-in cleared | E |

## Sessions, logout, Inactive
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| AUTH-041 | P | Logout from avatar menu | Avatar → Log out | Session row deleted; cookie cleared; LOGOUT logged; back to login | I, E |
| AUTH-042 | N | Reuse cookie after logout | Replay old cookie | 401 | I |
| AUTH-043 | N | Idle 60 min | Advance clock 61 min | 401; redirect to login | I |
| AUTH-044 | N | Absolute 12 h | Keep active, advance 12 h + 1 min | 401 | I |
| AUTH-045 | P | Activity extends idle window | Request at 59 min, again at 118 min | Still signed in | I |
| AUTH-046 | P | Admin makes signed-in user Inactive | User's next request | 401 + "account is inactive"; all their sessions deleted | I, E |
| AUTH-047 | P | Made Active again | Admin activates; user logs in | Works | I |
| AUTH-048 | S | Session token stored hashed | Read Session row | Only `tokenHash` | I |
| AUTH-049 | S | Forged / random cookie | Random 32-byte value | 401 | I |
| AUTH-050 | S | Session fixation | Set a cookie before login, log in | New token issued at login; old value invalid | I |
| AUTH-051 | N | Visit app page without session | `/dashboard` | Redirect to login | E |
| AUTH-052 | N | Signed-in user opens login page | `/login` | Redirect to own home page | E |

## Forgot / reset password
| ID | Type | Scenario | Steps / input | Expected | Level |
|---|---|---|---|---|---|
| AUTH-056 | P | Known email | Submit forgot password | "If that address has an account, we've sent a reset link."; link in Mailpit; PASSWORD_RESET_SENT logged | I, E |
| AUTH-057 | N | Unknown email | Submit | **Same** message and status; no email | I |
| AUTH-058 | P | Valid link | Open link, set strong password | Password changed; PASSWORD_SET logged; all other sessions ended; can log in with new password (+ code) | I, E |
| AUTH-059 | N | Link used twice | Open again | "Link expired or already used" | I |
| AUTH-060 | N | Link after 30 min | Advance clock | Refused | I |
| AUTH-061 | N | Older link after a newer one | Request twice, use first | Refused | I |
| AUTH-062 | N | Tampered token | Change one char | Refused | I |
| AUTH-063 | N | Weak password | `123`, 7 chars, only spaces | Rejected with rule message (min 10 chars) | U, I |
| AUTH-064 | N | Password and confirm differ | — | Error; not saved | E |
| AUTH-065 | S | Token stored hashed | Read PasswordResetToken | Only `tokenHash` | I |
| AUTH-066 | S | Rate limit forgot password | Many requests for one email | 429; inbox not flooded | I |
| AUTH-067 | N | Inactive user resets password | Valid link | Password may be set, but login still refused while Inactive | I |
| AUTH-068 | S | Reset link has no open redirect | Add `?next=https://evil.test` | Ignored; stays on portal | I |
| AUTH-069 | P | Old password stops working | After reset | Old password refused | I |

## Added in Phase 2 (automated)
| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| AUTH-021b | P | A User's correct code | Lands on My mailing lists (`/lists`) | I |
| AUTH-026b | S | Five simultaneous uses of one correct code | Exactly one session starts | I |
| AUTH-041b | N | Log out without a session | 200, nothing logged | I |
| AUTH-062b | N | Reset page opened without a token or with a malformed token | "This link is not complete." + link to ask again | E |
| SEC-062 | S | Before the page's script runs: forms use POST, submit button disabled, Enter does nothing | No submission, nothing in the URL | E |

Exact messages (PRD wording): "Email or password is incorrect." · "Your account is inactive. Ask your admin to make it Active again." · "That code isn't right. You have N tries left." · "This code has expired. Click Resend code to get a new one." · "Too many wrong codes. Please sign in again." · "Your sign-in has expired. Please sign in again." · "If that address has an account, we've sent a reset link." · "This link has expired or was already used. Ask for a new one." · "Too many attempts. Try again in a few minutes."
