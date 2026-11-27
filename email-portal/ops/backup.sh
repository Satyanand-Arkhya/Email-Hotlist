#!/usr/bin/env bash
# Backs up the portal database (Project Plan 10.4, PRD §8).
#
#   ops/backup.sh                 # writes backups/email_portal-<UTC time>.dump (+ .sha256)
#   BACKUP_DIR=/srv/backups BACKUP_KEEP_DAYS=30 ops/backup.sh
#
# - Postgres is the only thing to back up: it holds every user, list, email and log. Redis holds only the
#   sending queue; anything lost there is re-queued from the database by the worker's stuck-job check.
# - pg_dump runs inside the postgres container over its local socket, so no password is put on a command line.
# - The file is written as *.partial, checked with pg_restore --list, then renamed: a broken dump never looks final.
# - Files are private to the owner (umask 077). Copy them off the server (another machine / storage) as well.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

BACKUP_DIR=${BACKUP_DIR:-backups}
KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
DB_SERVICE=${DB_SERVICE:-postgres}
[[ "$KEEP_DAYS" =~ ^[0-9]{1,4}$ ]] || { echo "backup: BACKUP_KEEP_DAYS must be a whole number of days" >&2; exit 2; }

mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
out="$BACKUP_DIR/email_portal-$stamp.dump"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

docker compose exec -T "$DB_SERVICE" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-password' >"$tmp"
[[ -s "$tmp" ]] || { echo "backup: pg_dump wrote nothing" >&2; exit 1; }
# A dump that pg_restore can't list is not a backup.
docker compose exec -T "$DB_SERVICE" pg_restore --list <"$tmp" >/dev/null

mv "$tmp" "$out"
(cd "$BACKUP_DIR" && sha256sum "$(basename "$out")" >"$(basename "$out").sha256")
echo "backup: wrote $out ($(wc -c <"$out") bytes)"

# Keep the last KEEP_DAYS days; never delete the backup just made.
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'email_portal-*.dump' -o -name 'email_portal-*.dump.sha256' \) \
  -mtime +"$KEEP_DAYS" ! -name "$(basename "$out")*" -print -delete | sed 's/^/backup: removed old /'
