#!/usr/bin/env bash
# Smoke check of the production stack on this machine (Project Plan 10.6, Test Cases INFRA-100…INFRA-120).
# Builds the images, starts the full stack (Caddy HTTPS → app, worker, Postgres, Redis) with throw-away secrets
# under the project name "email-portal-smoke", checks it from the outside, then removes it with its data.
#
#   ops/prod-smoke.sh            # KEEP=1 ops/prod-smoke.sh leaves the stack running for a look around
set -euo pipefail
cd "$(dirname "$0")/.."

work=$(mktemp -d)
umask 077
envf="$work/.env.smoke"
gen() { node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"; }
HTTPS_PORT=${SMOKE_HTTPS_PORT:-58443}
HTTP_PORT=${SMOKE_HTTP_PORT:-58080}
MAILPIT=http://127.0.0.1:${SMOKE_MAILPIT_UI_PORT:-58125}
BASE="https://localhost:$HTTPS_PORT"
ADMIN_EMAIL=admin@smoke.example.com
ADMIN_PASSWORD=$(gen)
# Throw-away certificate authority + mailbox certificate (2 days), so email goes over TLS as in production.
certs="$work/certs"
mkdir -p "$certs"
(
  cd "$certs"
  export MSYS_NO_PATHCONV=1 # keeps "/CN=…" as written on Windows; only relative paths below
  openssl req -x509 -newkey rsa:2048 -nodes -keyout ca-key.pem -out ca.pem -days 2 -subj "/CN=Smoke test CA"     -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -keyout mailpit-key.pem -out mailpit.csr -subj "/CN=mailpit" 2>/dev/null
  printf 'subjectAltName=DNS:mailpit
basicConstraints=CA:FALSE
extendedKeyUsage=serverAuth
' >ext.cnf
  openssl x509 -req -in mailpit.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -out mailpit.pem -days 2     -extfile ext.cnf 2>/dev/null
  rm -f ca-key.pem mailpit.csr ext.cnf ca.srl
  chmod 644 ./*.pem # read by the containers' own users; throw-away test key
)
cert_dir=$certs
command -v cygpath >/dev/null && cert_dir=$(cygpath -m "$certs") # Docker on Windows needs a Windows path
chmod 755 "$work"

cat >"$envf" <<EOF
DOMAIN=localhost
ACME_EMAIL=ops@smoke.example.com
PUBLIC_URL=$BASE
HTTP_PORT=$HTTP_PORT
HTTPS_PORT=$HTTPS_PORT
POSTGRES_PASSWORD=$(gen)
APP_DB_PASSWORD=$(gen)
REDIS_PASSWORD=$(gen)
CODE_HMAC_KEY=$(gen)
WEBHOOK_SECRET=$(gen)
EMAIL_PROVIDER=smtp
SMTP_HOST=mailpit
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=alerts@smoke.example.com
SMTP_PASSWORD=$(gen)
SMOKE_CERT_DIR=$cert_dir
MAIL_SYSTEM_FROM=Arkhya Tech Email Portal <no-reply@smoke.example.com>
ADMIN_NAME=Smoke Admin
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_INITIAL_PASSWORD=$ADMIN_PASSWORD
IMAGE_TAG=smoke
EOF

envf_arg=$envf
command -v cygpath >/dev/null && envf_arg=$(cygpath -m "$envf")
# MSYS_NO_PATHCONV: Git Bash on Windows would rewrite container paths such as /certs/ca.pem into Windows paths.
dc() { MSYS_NO_PATHCONV=1 docker compose -p email-portal-smoke -f deploy/docker-compose.prod.yml -f deploy/docker-compose.smoke.yml --env-file "$envf_arg" "$@"; }
cleanup() {
  if [[ -z "${KEEP:-}" ]]; then dc --profile tools down -v --remove-orphans >/dev/null 2>&1 || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

pass=0
ok() { pass=$((pass + 1)); echo "  PASS $1"; }
die() { echo "  FAIL $1" >&2; dc logs --tail 40 app worker caddy >&2 || true; exit 1; }
c() { curl -sk --max-time 15 "$@"; }

echo "1. Build and start"
dc --profile tools build --quiet
dc run --rm migrate >/dev/null
dc up -d --wait --wait-timeout 180 >/dev/null
ok "INFRA-100 images build; migrations + first Admin run; all services healthy"

echo "2. Outside view"
[[ "$(c "$BASE/api/health")" == '{"status":"ok"}' ]] || die "INFRA-101 health over HTTPS"
ok "INFRA-101 health check answers over HTTPS"
code=$(c -o /dev/null -w '%{http_code} %{redirect_url}' "http://localhost:$HTTP_PORT/login")
[[ "$code" == 30[18]\ https://* ]] || die "INFRA-102 http → https redirect (got $code)"
ok "INFRA-102 plain http redirects to https"
h=$(c -D - -o /dev/null "$BASE/login")
grep -qi '^content-security-policy:.*nonce-' <<<"$h" || die "INFRA-103 CSP with nonce"
grep -qi '^strict-transport-security: max-age=63072000' <<<"$h" || die "INFRA-103 HSTS"
grep -qi '^x-frame-options: DENY' <<<"$h" || die "INFRA-103 frame"
! grep -qiE '^(server|x-powered-by|via):' <<<"$h" || die "INFRA-103 server name leaked"
ok "INFRA-103 security headers present (CSP nonce, HSTS, frame); no Server / X-Powered-By / Via"
for svc in postgres redis app worker; do
  # "->" appears only for a port published on the host.
  [[ "$(docker ps --filter "name=email-portal-smoke-$svc-1" --format '{{.Ports}}')" != *"->"* ]] \
    || die "INFRA-104 $svc publishes a port"
done
ok "INFRA-104 only Caddy is reachable from outside (database, queue, app and worker publish no ports)"
[[ "$(docker network inspect email-portal-smoke_data -f '{{.Internal}}')" == true ]] || die "INFRA-105 data network"
ok "INFRA-105 database/queue network has no route out"

echo "3. Containers"
for svc in app worker; do
  [[ "$(dc exec -T "$svc" id -u)" != 0 ]] || die "INFRA-106 $svc runs as root"
  dc exec -T "$svc" sh -c 'touch /tmp/x' || die "INFRA-107 $svc can't write its temp folder (probe broken?)"
  if dc exec -T "$svc" sh -c 'touch /app/x' 2>/dev/null; then die "INFRA-107 $svc can write its code"; fi
  if dc exec -T "$svc" sh -c 'touch /x' 2>/dev/null; then die "INFRA-107 $svc can write the root filesystem"; fi
done
ok "INFRA-106 app and worker run as a non-root user"
ok "INFRA-107 app and worker can't change their own files (read-only)"
dc logs worker | grep -q '"worker started"' || die "INFRA-108 worker started"
ok "INFRA-108 worker started"
if dc exec -T app sh -c 'env' | grep -qE '^(MIGRATION_DATABASE_URL|ADMIN_INITIAL_PASSWORD|POSTGRES_PASSWORD)='; then
  die "INFRA-109 app sees owner/admin secrets"
fi
ok "INFRA-109 app and worker don't get the database owner password or the first-Admin password"

echo "4. Real sign-in through the proxy"
jar="$work/cookies"
r=$(c -c "$jar" -b "$jar" -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" "$BASE/api/auth/login")
[[ "$r" == *'"next":"code"'* ]] || die "INFRA-110 login step 1: $r"
signin_code=""
for _ in $(seq 1 30); do
  id=$(c "$MAILPIT/api/v1/search?query=to:$ADMIN_EMAIL" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=JSON.parse(s).messages||[];console.log(m[0]?m[0].ID:"")})')
  if [[ -n "$id" ]]; then
    signin_code=$(c "$MAILPIT/api/v1/message/$id" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s).Text||"";const m=t.match(/\b(\d{6})\b/);console.log(m?m[1]:"")})')
    [[ -n "$signin_code" ]] && break
  fi
  sleep 1
done
[[ -n "$signin_code" ]] || die "INFRA-110 sign-in code email"
r=$(c -c "$jar" -b "$jar" -H "Origin: $BASE" -H 'Content-Type: application/json' -d "{\"code\":\"$signin_code\"}" "$BASE/api/auth/verify-code")
[[ "$r" == *'"redirectTo":"/admin'* ]] || die "INFRA-110 code step: $r"
grep -q '__Host-' "$jar" || die "INFRA-110 session cookie uses the __Host- prefix on https"
[[ "$(c -b "$jar" "$BASE/api/auth/me")" == *"$ADMIN_EMAIL"* ]] || die "INFRA-110 signed in"
ok "INFRA-110 Admin signs in over HTTPS with the emailed code; __Host- session cookie"
r=$(c -o /dev/null -w '%{http_code}' -b "$jar" -H 'Origin: https://evil.example' -X POST "$BASE/api/auth/logout")
[[ "$r" == 403 ]] || die "INFRA-111 cross-site post (got $r)"
ok "INFRA-111 a post from another site is refused through the proxy (403)"

echo "5. Spoofed client address (negative)"
limited=""
for i in $(seq 1 25); do
  s=$(c -o /dev/null -w '%{http_code}' -H "Origin: $BASE" -H 'Content-Type: application/json' \
    -H "X-Forwarded-For: 10.$((i % 250)).$((i * 7 % 250)).$i" \
    -d "{\"email\":\"nobody$i@smoke.example.com\",\"password\":\"wrong-password-$i\"}" "$BASE/api/auth/login")
  if [[ "$s" == 429 ]]; then limited=$i; break; fi
done
[[ -n "$limited" && "$limited" -le 21 ]] || die "INFRA-112 per-address limit bypassed with fake X-Forwarded-For"
ok "INFRA-112 a fake X-Forwarded-For doesn't dodge the per-address sign-in limit (429 at try $limited)"
big=$(head -c 27000000 /dev/zero | tr '\0' 'a' | c -o /dev/null -w '%{http_code}' -H "Origin: $BASE" \
  -H 'Content-Type: text/plain' --data-binary @- "$BASE/api/auth/login")
[[ "$big" == 413 ]] || die "INFRA-113 oversized body (got $big)"
ok "INFRA-113 a body over 25 MB is stopped at the proxy (413)"
[[ "$(c -o /dev/null -w '%{http_code}' "$BASE/api/admin/users")" == 401 ]] || die "INFRA-114 admin API without session"
ok "INFRA-114 Admin API without a session is refused (401)"

echo "6. Email transport"
# Signs in to the mailbox like Microsoft 365 (STARTTLS on 587, then user + password) from inside the worker,
# using the portal's own mail library; exit 0 only if the certificate is trusted and the sign-in works.
smtp_probe() { # CA file ("" = none), password
  dc exec -T -e "NODE_EXTRA_CA_CERTS=$1" -e "PROBE_PASS=$2" worker node -e '
  const t = require("nodemailer").createTransport({ host: "mailpit", port: 587, secure: false, requireTLS: true,
    tls: { minVersion: "TLSv1.2" }, auth: { user: process.env.SMTP_USER, pass: process.env.PROBE_PASS } });
  t.verify().then(() => process.exit(0), () => process.exit(1));' 2>/dev/null
}
smtp_pass=$(grep '^SMTP_PASSWORD=' "$envf" | cut -d= -f2-)
smtp_probe /certs/ca.pem "$smtp_pass" || die "INFRA-115 STARTTLS + sign-in refused (probe broken?)"
if smtp_probe "" "$smtp_pass"; then die "INFRA-115 untrusted mail certificate accepted"; fi
if smtp_probe /certs/ca.pem "wrong-password"; then die "INFRA-115 wrong SMTP password accepted"; fi
ok "INFRA-115 mail like Microsoft 365: STARTTLS on 587 + sign-in works; unknown certificate or wrong password refused"

if [[ -n "${ZAP:-}" ]]; then
  echo "7. OWASP ZAP baseline scan (Project Plan 10.2) — signed out, then signed in as Admin"
  # ZAP shares Caddy's network namespace, so https://localhost/ inside ZAP is the real proxy → app path.
  zapdir="$work/zap"
  mkdir -p "$zapdir" && chmod 777 "$zapdir"
  zap_mount=$zapdir
  command -v cygpath >/dev/null && zap_mount=$(cygpath -m "$zapdir")
  session=$(awk '$6 ~ /ep_session$/ {print $6 "=" $7}' "$jar")
  [[ -n "$session" ]] || die "ZAP: no session cookie to scan with"
  zap() { # name, start path, extra ZAP options
    MSYS_NO_PATHCONV=1 docker run --rm --network "container:email-portal-smoke-caddy-1" -v "$zap_mount:/zap/wrk:rw" \
      ghcr.io/zaproxy/zaproxy:2.16.1 zap-baseline.py -t "https://localhost$2" -m 3 -I -J "$1.json" -r "$1.html" \
      ${3:+-z "$3"} >"$zapdir/$1.log" 2>&1 || true
    [[ -s "$zapdir/$1.json" ]] || { tail -20 "$zapdir/$1.log" >&2; die "ZAP $1: no report"; }
  }
  zap signed-out /login
  # Every request carries the Admin session cookie (ZAP's replacer), so the spider sees the signed-in pages.
  zap admin /admin "-config replacer.full_list(0).description=session -config replacer.full_list(0).enabled=true \
-config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstr=Cookie \
-config replacer.full_list(0).regex=false -config replacer.full_list(0).replacement=$session"
  # The anti-CSRF rule only looks for a hidden token field in HTML forms. This portal's forms send JSON with
  # fetch, and every changing request is refused unless its Origin / Sec-Fetch-Site is the portal itself; a
  # cross-site HTML form can't send JSON; cookies are SameSite=Strict. Proven live by INFRA-116 below and by
  # AUTH-018, SEC-011, SEC-012 and the 415 tests. Accepted with that reason; anything else Medium+ fails.
  csrf() { c -o /dev/null -w '%{http_code}' "$@" -d '{"email":"a@b.co","password":"x"}' "$BASE/api/auth/login"; }
  [[ "$(csrf -H 'Origin: https://evil.example' -H 'Content-Type: application/json')" == 403 ]] || die "INFRA-116 other site"
  [[ "$(csrf -H 'Content-Type: application/json')" == 403 ]] || die "INFRA-116 no Origin / Referer"
  [[ "$(csrf -H 'Sec-Fetch-Site: cross-site' -H "Origin: $BASE" -H 'Content-Type: application/json')" == 403 ]]     || die "INFRA-116 Sec-Fetch-Site cross-site"
  [[ "$(csrf -H "Origin: $BASE" -H 'Content-Type: text/plain')" == 415 ]] || die "INFRA-116 form-style body"
  ok "INFRA-116 sign-in refuses other sites, missing Origin, cross-site fetch and form-style bodies (no CSRF)"
  # Medium or High findings fail the check; Low / Informational are listed for review.
  report=$(ZAP_ACCEPTED="10202" node -e '
    const fs = require("fs"); let bad = 0; const lines = [];
    const accepted = new Set((process.env.ZAP_ACCEPTED || "").split(","));
    for (const f of process.argv.slice(1)) {
      const r = JSON.parse(fs.readFileSync(f, "utf8"));
      const urls = new Set();
      for (const site of r.site || []) for (const a of site.alerts || []) {
        const risk = Number(a.riskcode);
        const ok = accepted.has(String(a.pluginid));
        if (risk >= 2 && !ok) bad++;
        (a.instances || []).forEach((i) => urls.add(i.uri));
        lines.push(`${f.replace(/.*[\\/]/, "")}: [${["Info","Low","Medium","High"][risk]}] ${a.pluginid} ${a.name} (${a.count} found)${ok ? " — accepted, see INFRA-116" : ""}`);
      }
    }
    console.log(lines.join("\n") || "no alerts"); process.exit(bad ? 1 : 0);
  ' "$zapdir/signed-out.json" "$zapdir/admin.json") || { echo "$report" >&2; die "INFRA-120 ZAP found Medium/High issues"; }
  echo "$report" | sed 's/^/    /'
  cp "$zapdir"/*.html "$zapdir"/*.json test-results/ 2>/dev/null || { mkdir -p test-results && cp "$zapdir"/*.html "$zapdir"/*.json test-results/; }
  ok "INFRA-120 OWASP ZAP baseline: no Medium or High findings (reports in test-results/)"
fi

echo "All $pass production smoke checks passed."
