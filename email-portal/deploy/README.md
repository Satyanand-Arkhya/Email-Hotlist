# Deploying the Arkhya Tech Email Portal

Production runs as one Docker Compose stack: **Caddy** (HTTPS, the only thing reachable from outside) → **app**
(Next.js) and **worker** (background sender), with **PostgreSQL** and **Redis** on an internal network that has no
route out. All commands below run from the `email-portal` folder on the server.

## What you need first

- A Linux server with Docker Engine 24+ and the Compose plugin; ports 80 and 443 open.
- A DNS name (for example `mail-portal.arkhyatech.com`) pointing at the server.
- The Microsoft 365 mailbox alerts@arkhyatech.com set up for sending (see **Microsoft 365** below).

## Microsoft 365 (sending as alerts@arkhyatech.com)

The portal sends through Microsoft 365 (`smtp.office365.com`, port 587, STARTTLS) as **alerts@arkhyatech.com**.
Microsoft allows about **30 emails a minute** and **10,000 recipients a day** per mailbox. The portal stays at
25 a minute (`SEND_RATE_PER_MINUTE=25`).

### One-time set-up (Microsoft 365 administrator)

1. Make sure **alerts@arkhyatech.com** exists as a licensed mailbox.
2. Allow SMTP sign-in for that one mailbox (Exchange Online PowerShell):
   ```powershell
   Connect-ExchangeOnline
   Set-CASMailbox -Identity alerts@arkhyatech.com -SmtpClientAuthenticationDisabled $false
   ```
3. **Recommended: app sign-in (OAuth).** Microsoft is retiring password sign-in for SMTP, so use this unless
   password sign-in is confirmed to still work in your tenant.
   1. Microsoft Entra admin center › **App registrations** › **New registration**. Name it
      "Arkhya Email Portal sender", single tenant. Note the **Application (client) ID** and **Directory (tenant) ID**.
   2. **Certificates & secrets** › **New client secret**. Copy the secret _Value_ now, and note its expiry date:
      it must be renewed before then.
   3. **API permissions** › **Add a permission** › **APIs my organization uses** › _Office 365 Exchange Online_ ›
      **Application permissions** › **SMTP.SendAsApp**, then **Grant admin consent**.
   4. Entra › **Enterprise applications** › the same app: note its **Object ID**. Then, in Exchange Online PowerShell:
      ```powershell
      New-ServicePrincipal -AppId <Application (client) ID> -ObjectId <Enterprise app Object ID>
      Add-MailboxPermission -Identity alerts@arkhyatech.com -User <Enterprise app Object ID> -AccessRights FullAccess
      ```
   Settings: `SMTP_AUTH=oauth2-microsoft`, `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`.
4. **Only if password sign-in still works in your tenant:** `SMTP_AUTH=password` and the mailbox password in
   `SMTP_PASSWORD`. Multi-factor sign-in or Security Defaults block this; use OAuth instead.
5. arkhyatech.com is already on Microsoft 365. Check that SPF includes `spf.protection.outlook.com`, that DKIM is
   switched on (Microsoft Defender › Email authentication), and that a DMARC record exists, so the emails aren't
   marked as spam.

### Testing with 3–4 emails (test mode)

Test mode makes sure nobody outside your test addresses can get an email, even if a real mailing list is chosen by
mistake.

1. In `.env` (local testing) or `deploy/.env.production`:
   ```ini
   EMAIL_PROVIDER=smtp
   SMTP_HOST=smtp.office365.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=alerts@arkhyatech.com
   SMTP_AUTH=oauth2-microsoft
   MS_TENANT_ID=…
   MS_CLIENT_ID=…
   MS_CLIENT_SECRET=…
   MAIL_SYSTEM_FROM=Arkhya Tech Email Portal <alerts@arkhyatech.com>
   SEND_RATE_PER_MINUTE=25
   SEND_CONCURRENCY=1
   # Test mode: only these may receive postings (addresses or @domain), at most 4 per posting
   SEND_TEST_ALLOWLIST=you@arkhyatech.com, colleague1@arkhyatech.com, colleague2@arkhyatech.com, colleague3@arkhyatech.com
   SEND_TEST_MAX_RECIPIENTS=4
   ```
2. Check the settings with one email: `pnpm mail:test you@arkhyatech.com`. It prints "Sent" or a plain reason,
   for example "Microsoft refused the sign-in for sending (invalid_client)".
3. Start the portal (`pnpm build && pnpm start`, and `pnpm worker` in a second window; or the Docker stack). Sign
   in, create a mailing list with 3–4 of the test addresses, and post. Status shows each one as it goes out.
4. Check: the email arrives from _Your Name &lt;alerts@arkhyatech.com&gt;_, and **Reply** goes to your own address.
5. Things to know while testing:
   - A posting to more than 4 people, or to anyone not on the list, is refused with the reason. The Posting page
     shows a "Test mode" note.
   - Sign-in codes and login details also go through alerts@arkhyatech.com. Portal accounts must use real
     mailboxes; test mode doesn't limit these system emails.
   - Microsoft accepts an email to a non-existent address and sends a "couldn't be delivered" report later, to the
     alerts@arkhyatech.com inbox. The portal can't see those reports through SMTP, so it shows such an address as
     Delivered. Only addresses refused at once show as Bounced. Check the alerts inbox for these reports during
     the test.
6. Going live: remove `SEND_TEST_ALLOWLIST` and `SEND_TEST_MAX_RECIPIENTS` and restart the app and worker.

## First start

```bash
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production          # fill in every value; generate each secret separately
C="docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.production"
$C build
$C run --rm migrate                        # migrations, app database account, first Admin
$C up -d
```

Then delete `ADMIN_INITIAL_PASSWORD` from `deploy/.env.production`. Sign in as the Admin and change the password with
**Forgot password**.

The app refuses to start if a setting is missing or weak (for example SMTP without TLS to a remote server, or the
"simulated" email provider on a public address). `$C logs app` names the setting, never its value.

## Updating

```bash
git pull
$C build
bash ops/backup.sh                          # always back up before migrations (see below)
$C run --rm migrate
$C up -d
```

## Backups

- `bash ops/backup.sh` writes `backups/email_portal-<UTC time>.dump` and a `.sha256` file. It keeps 14 days
  (`BACKUP_KEEP_DAYS`). Only PostgreSQL needs backing up: Redis holds the sending queue only, and the worker
  re-queues anything missing from the database.
- Against the production stack, tell the scripts which Compose files to use:
  ```bash
  export COMPOSE_FILE=deploy/docker-compose.prod.yml COMPOSE_ENV_FILES=deploy/.env.production
  ```
- Run it every night from cron, and copy the `backups/` folder to another machine or storage:
  ```cron
  15 2 * * * cd /srv/email-portal && COMPOSE_FILE=deploy/docker-compose.prod.yml COMPOSE_ENV_FILES=deploy/.env.production BACKUP_DIR=/srv/backups bash ops/backup.sh >> /var/log/email-portal-backup.log 2>&1
  ```
- Test a backup every month without touching live data. Restore it into a scratch database, look, then drop it:
  ```bash
  bash ops/restore.sh /srv/backups/email_portal-….dump --target email_portal_restore_check --yes
  ```

## Restoring after a failure

```bash
$C stop app worker
bash ops/restore.sh /srv/backups/email_portal-….dump --target email_portal --yes
$C run --rm migrate      # on a new server: also sets the app account's password again
$C up -d
```

## Checks

- `bash ops/prod-smoke.sh` builds and starts a full copy of this stack on any machine with Docker, using
  throw-away secrets. It checks HTTPS, headers, network isolation, non-root read-only containers, a real sign-in,
  CSRF and rate-limit protection, and TLS to the mail server, then removes everything. Add `ZAP=1` for an OWASP ZAP
  baseline scan; the reports are saved in `test-results/`.
- `bash ops/backup-restore-check.sh` proves backup → restore → identical data on the development stack.
- Both run in CI (job "operations").
