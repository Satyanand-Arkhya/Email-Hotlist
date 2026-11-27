/**
 * Sends ONE test email with the current mail settings, to check them before real use (e.g. Microsoft 365):
 *
 *   pnpm mail:test you@arkhyatech.com
 *
 * Uses exactly the same code as the portal. Prints the outcome in plain words, never a password, secret or token.
 * In test mode (SEND_TEST_ALLOWLIST) the address must be on the test list.
 */
import { parseEnv } from "../src/server/env-schema";
import { isValidEmail, normaliseEmail } from "../src/lib/email-address";
import { isAllowed, parseAllowlist } from "../src/lib/test-recipients";

async function main() {
  const to = normaliseEmail(process.argv[2] ?? "");
  if (!isValidEmail(to)) {
    console.error("Usage: pnpm mail:test <email address>");
    process.exit(2);
  }
  let e;
  try {
    e = parseEnv(process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
  const allow = e.SEND_TEST_ALLOWLIST ? parseAllowlist(e.SEND_TEST_ALLOWLIST) : null;
  if (allow && !isAllowed(to, allow)) {
    console.error(`${to} isn't on the test list (SEND_TEST_ALLOWLIST). Nothing was sent.`);
    process.exit(1);
  }
  const { emailSender } = await import("../src/server/email/sender");
  const { systemMailbox } = await import("../src/server/email/system-mailbox");
  const from = systemMailbox();
  console.log(`Sending one test email to ${to}`);
  console.log(
    `  server ${e.SMTP_HOST}:${e.SMTP_PORT} (${e.SMTP_SECURE ? "TLS" : ["127.0.0.1", "localhost"].includes(e.SMTP_HOST) ? "local, no TLS" : "STARTTLS required"}), sign-in: ${e.SMTP_AUTH}`,
  );
  console.log(`  from   ${from.name ? `${from.name} <${from.address}>` : from.address}`);
  try {
    const r = await emailSender().send({
      to,
      subject: "Arkhya Tech Email Portal — test email",
      text: `This is a test email from the Arkhya Tech Email Portal, sent ${new Date().toISOString()}.\nIf you can read it, sending works.`,
      html: `<p>This is a test email from the <strong>Arkhya Tech Email Portal</strong>, sent ${new Date().toISOString()}.</p><p>If you can read it, sending works.</p>`,
    });
    console.log(
      `Sent. The mail server accepted it${r.messageId ? ` (id ${r.messageId})` : ""}. Check the inbox (and Junk).`,
    );
    process.exit(0);
  } catch (err) {
    console.error(`Not sent: ${err instanceof Error ? err.message : "unknown error"}`);
    process.exit(1);
  }
}

void main();
