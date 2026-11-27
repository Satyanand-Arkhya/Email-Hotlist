#!/usr/bin/env bash
# Restores a backup made by ops/backup.sh (Project Plan 10.4).
#
#   bash ops/restore.sh backups/email_portal-20261127T010000Z.dump --target email_portal_restore_check --yes
#   bash ops/restore.sh backups/email_portal-20261127T010000Z.dump --target email_portal --yes   # replaces the live data
#
# Safety:
# - Needs --yes: the target database is dropped and recreated.
# - Needs the matching .sha256 file and checks it first: a damaged or swapped file is refused.
# - The target name must be plain lower-case letters, digits and "_".
# - Restoring over the live database: stop the app and worker first (docker compose stop app worker).
#   Open connections are closed by the restore.
# - After restoring on a NEW server, run `pnpm db:app-role` so the app account can sign in again
#   (account passwords are not part of a database backup).
set -euo pipefail
cd "$(dirname "$0")/.."

usage() { echo "usage: ops/restore.sh <file.dump> --target <database> --yes" >&2; exit 2; }
file="" target="" yes=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) [[ $# -ge 2 ]] || usage; target=$2; shift 2 ;;
    --yes) yes=1; shift ;;
    -*) usage ;;
    *) [[ -z "$file" ]] || usage; file=$1; shift ;;
  esac
done
[[ -n "$file" && -n "$target" ]] || usage
[[ "$target" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo "restore: invalid database name \"$target\"" >&2; exit 2; }
[[ "$target" != postgres && "$target" != template0 && "$target" != template1 ]] || { echo "restore: refusing system database \"$target\"" >&2; exit 2; }
[[ -f "$file" ]] || { echo "restore: no such file: $file" >&2; exit 2; }
[[ -f "$file.sha256" ]] || { echo "restore: missing checksum file $file.sha256" >&2; exit 2; }
(cd "$(dirname "$file")" && sha256sum --check --status "$(basename "$file").sha256") \
  || { echo "restore: checksum does not match; the file is damaged or was changed" >&2; exit 1; }
[[ -n "$yes" ]] || { echo "restore: this drops and recreates \"$target\"; add --yes to go ahead" >&2; exit 2; }

DB_SERVICE=${DB_SERVICE:-postgres}
psql_admin() { docker compose exec -T "$DB_SERVICE" sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -q "$@"' sh "$@"; }

# The app account is shared by all databases on the server; the dump's grants need it to exist.
psql_admin -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'email_portal_app') THEN CREATE ROLE email_portal_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END \$\$;"
psql_admin -c "DROP DATABASE IF EXISTS \"$target\" WITH (FORCE)"
psql_admin -c "CREATE DATABASE \"$target\""
docker compose exec -T "$DB_SERVICE" sh -c 'exec pg_restore -U "$POSTGRES_USER" -d "$1" --exit-on-error --no-password' sh "$target" <"$file"
echo "restore: \"$target\" restored from $file"
