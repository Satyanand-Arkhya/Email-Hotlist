#!/usr/bin/env bash
# Proves backup + restore work end to end (Project Plan 10.4, Test Cases DATA-040…DATA-049).
# Backs up the live database, restores it into a scratch database, compares every table's row count and the
# database rules (append-only activity log trigger, app-account grants), checks the refusals, then cleans up.
#
#   ops/backup-restore-check.sh
set -euo pipefail
cd "$(dirname "$0")/.."

CHECK_DB=email_portal_restore_check
work=$(mktemp -d)
trap 'rm -rf "$work"; psql_q postgres -c "DROP DATABASE IF EXISTS $CHECK_DB WITH (FORCE)" >/dev/null 2>&1 || true' EXIT
psql_q() { local db=$1; shift; docker compose exec -T postgres sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1" -qtA "${@:2}"' sh "$db" "$@"; }
live_db=$(docker compose exec -T postgres sh -c 'printf %s "$POSTGRES_DB"')
pass=0
ok() { pass=$((pass + 1)); echo "  PASS $1"; }
die() { echo "  FAIL $1" >&2; exit 1; }
expect_refused() { # name, expected message, command...
  local name=$1 msg=$2; shift 2
  local out
  if out=$("$@" 2>&1); then die "$name: was not refused"; fi
  [[ "$out" == *"$msg"* ]] || die "$name: wrong message: $out"
  ok "$name"
}

echo "1. Backup"
BACKUP_DIR="$work" bash ops/backup.sh >/dev/null
dump=$(ls "$work"/email_portal-*.dump)
[[ -f "$dump.sha256" ]] || die "DATA-040 checksum file written"
ok "DATA-040 backup written with checksum, no partial file left"
[[ -z "$(ls "$work"/*.partial 2>/dev/null)" ]] || die "partial file left behind"
if [[ "$(uname -s)" != MINGW* && "$(uname -s)" != MSYS* ]]; then
  [[ "$(stat -c %a "$dump")" == 600 ]] || die "DATA-041 backup readable by others"
  ok "DATA-041 backup file is private (600)"
fi

echo "2. Refusals (negative)"
expect_refused "DATA-042 restore without --yes" "add --yes" bash ops/restore.sh "$dump" --target "$CHECK_DB"
expect_refused "DATA-043 bad target name" "invalid database name" bash ops/restore.sh "$dump" --target 'x";DROP' --yes
expect_refused "DATA-043b system database" "refusing system database" bash ops/restore.sh "$dump" --target postgres --yes
expect_refused "DATA-044 missing file" "no such file" bash ops/restore.sh "$work/nope.dump" --target "$CHECK_DB" --yes
cp "$dump" "$work/tampered.dump"; cp "$dump.sha256" "$work/tampered.dump.sha256"
sed -i "s/$(basename "$dump")/tampered.dump/" "$work/tampered.dump.sha256"
printf 'x' >>"$work/tampered.dump"
expect_refused "DATA-045 damaged file" "checksum does not match" bash ops/restore.sh "$work/tampered.dump" --target "$CHECK_DB" --yes
cp "$dump" "$work/nosum.dump"
expect_refused "DATA-046 no checksum file" "missing checksum" bash ops/restore.sh "$work/nosum.dump" --target "$CHECK_DB" --yes
expect_refused "DATA-047 bad keep-days" "whole number" env BACKUP_DIR="$work" BACKUP_KEEP_DAYS='1;rm' bash ops/backup.sh

echo "3. Restore into $CHECK_DB and compare"
bash ops/restore.sh "$dump" --target "$CHECK_DB" --yes >/dev/null
tables=$(psql_q "$live_db" -c "select tablename from pg_tables where schemaname='public' order by 1")
for t in $tables; do
  a=$(psql_q "$live_db" -c "select count(*) from \"$t\"")
  b=$(psql_q "$CHECK_DB" -c "select count(*) from \"$t\"")
  [[ "$a" == "$b" ]] || die "DATA-048 $t: live $a rows, restored $b"
done
ok "DATA-048 every table has the same row count ($(echo "$tables" | wc -w) tables)"
# Rules survive: the activity log stays append-only, the app account keeps its rights but can't read migrations.
if psql_q "$CHECK_DB" -c 'update "ActivityLog" set action = action' >/dev/null 2>&1; then
  n=$(psql_q "$CHECK_DB" -c 'select count(*) from "ActivityLog"')
  [[ "$n" == 0 ]] || die "DATA-049 activity log could be changed after restore"
fi
psql_q "$CHECK_DB" -c "select 1 from pg_trigger where tgname in ('ActivityLog_no_update_delete','ActivityLog_no_truncate') having count(*) = 2" | grep -q 1 || die "DATA-049 trigger missing"
[[ "$(psql_q "$CHECK_DB" -c "select has_table_privilege('email_portal_app','\"User\"','SELECT')")" == t ]] || die "DATA-049 app grants"
[[ "$(psql_q "$CHECK_DB" -c "select has_table_privilege('email_portal_app','_prisma_migrations','SELECT')")" == f ]] || die "DATA-049 app reads migrations"
ok "DATA-049 append-only trigger and app-account grants restored"

echo "All $pass backup/restore checks passed."
