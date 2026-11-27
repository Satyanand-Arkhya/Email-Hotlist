# TC-09 — Database rules and consistency (PRD §8)

| ID | Type | Scenario | Expected | Level |
|---|---|---|---|---|
| DATA-001 | P | Migrations apply on empty DB and are repeatable | 11 tables, indexes, constraints | I |
| DATA-002 | N | Duplicate user email (any case) | Unique violation handled → friendly error | I |
| DATA-003 | N | Duplicate live category per user | Refused; allowed once the other is deleted | I |
| DATA-004 | N | Duplicate live address per list | Refused; allowed after soft delete | I |
| DATA-005 | P | Soft delete sets deletedAt + deletedBy | Lists and addresses | I |
| DATA-006 | P | Failed-address delete is a hard delete | Row count of EmailRecipient drops; no deletedAt column on it | I |
| DATA-007 | P | Email.recipientCount fixed at send time | Unchanged after deletes | I |
| DATA-008 | S | ActivityLog append-only at DB level | UPDATE/DELETE by app role → permission denied | I |
| DATA-009 | P | Deleting a user is not possible (only Inactive) | No delete route; FK integrity | I |
| DATA-010 | P | Transactions: send creates Email + links + recipients atomically | Failure mid-way leaves nothing behind | I |
| DATA-011 | P | Concurrent adds of the same address | Exactly one row | I |
| DATA-012 | P | Concurrent deletes of same failed ids | No error leak; rows gone once | I |
| DATA-013 | P | Counts consistent across screens (status rule: Sent if any SENT/PENDING, else Failed) | Single shared function / SQL view used by all endpoints | U, I |
| DATA-014 | P | Backup and restore | Restored DB passes DATA-001 and smoke tests | Manual |
| DATA-015 | N | Sign-in code wrong-try counter can't go past 5 (CHECK) | Refused | I |
| DATA-016 | P | Prisma finds no drift after the hand-written SQL (partial indexes, checks, trigger) | `migrate dev --create-only` produces an empty migration | Manual (each new migration) |

Sub-cases automated in Phase 1: DATA-002a (lower case, no spaces), DATA-002b (duplicate email), DATA-002c (blank name), DATA-004b (bounce fields set together), DATA-006b (one row per address per posting).
