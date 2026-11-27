/**
 * Reads emails caught by Mailpit (the local test mailbox), so tests can check what was sent and
 * pick up sign-in codes, login details and reset links. Mailpit API: /api/v1/...
 */
export interface MailpitAddress {
  Name: string;
  Address: string;
}
export interface MailpitSummary {
  ID: string;
  From: MailpitAddress;
  To: MailpitAddress[];
  Subject: string;
  Created: string;
}
export interface MailpitMessage extends MailpitSummary {
  Text: string;
  HTML: string;
  Cc: MailpitAddress[] | null;
  Bcc: MailpitAddress[] | null;
  ReplyTo: MailpitAddress[];
}

function api(path: string): string {
  const base = process.env.MAILPIT_API;
  if (!base) throw new Error("MAILPIT_API is not set (integration global setup not run?)");
  return base + path;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`Mailpit ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

export async function clearMailbox(): Promise<void> {
  const res = await fetch(api("/api/v1/messages"), { method: "DELETE" });
  if (!res.ok) throw new Error(`Mailpit clear failed: ${res.status}`);
}

export async function listMessages(): Promise<MailpitSummary[]> {
  const body = await json<{ messages: MailpitSummary[] }>(await fetch(api("/api/v1/messages")));
  return body.messages;
}

export async function getMessage(id: string): Promise<MailpitMessage> {
  return json<MailpitMessage>(await fetch(api(`/api/v1/message/${encodeURIComponent(id)}`)));
}

/** Waits until a message to `to` arrives (polls), then returns it in full. */
export async function waitForMessageTo(to: string, { timeoutMs = 10_000, subjectIncludes = "" } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = (await listMessages()).find(
      (m) => m.To.some((a) => a.Address.toLowerCase() === to.toLowerCase()) && m.Subject.includes(subjectIncludes),
    );
    if (found) return getMessage(found.ID);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No email to ${to} within ${timeoutMs} ms`);
}

/** Pulls the first 6-digit sign-in code out of an email's text. */
export function extractCode(message: MailpitMessage): string {
  const m = /\b(\d{6})\b/.exec(message.Text);
  if (!m?.[1]) throw new Error("No 6-digit code in email");
  return m[1];
}
