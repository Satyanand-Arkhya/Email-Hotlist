/** Shared types and error classes for every email provider (no imports, so no circular dependencies). */
export interface MailAddress {
  name: string;
  address: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Defaults to MAIL_SYSTEM_FROM (alerts@arkhyatech.com in production). Structured, so the name is encoded safely. */
  from?: string | MailAddress;
  replyTo?: string;
  /** Lets providers that support it drop a repeated send of the same message (recipient id). */
  idempotencyKey?: string;
}

export interface SendResult {
  messageId: string;
  /** Simulated provider only: the address will bounce after being accepted (as a real bounce report would say). */
  simulatedBounce?: BounceReason;
}

export type BounceReason = "BOUNCED" | "NOT_FOUND";

/** A bounce reported later by the provider (webhook), already checked for a valid signature. */
export interface BounceEvent {
  id: string;
  providerMessageId: string;
  reason: BounceReason;
}

export interface EmailSender {
  send(message: OutgoingEmail): Promise<SendResult>;
  /** Checks a bounce report's signature and reads it. Throws WebhookAuthError if it can't be trusted. */
  readWebhook?(headers: Headers, rawBody: string, now?: Date): BounceEvent[];
}

/** Try again later (busy server, network problem). The worker retries with back-off. */
export class TemporarySendError extends Error {
  override name = "TemporarySendError";
}
/** Will never succeed (for example rejected as spam). Not retried; the recipient becomes Failed. */
export class PermanentSendError extends Error {
  override name = "PermanentSendError";
}
/** The receiving server says the address can't receive mail. The recipient becomes Bounced. */
export class RecipientRejectedError extends Error {
  override name = "RecipientRejectedError";
  constructor(
    readonly reason: BounceReason,
    message: string,
  ) {
    super(message);
  }
}
export class WebhookAuthError extends Error {
  override name = "WebhookAuthError";
}

/** Defence in depth against header injection: a subject is always a single line. */
export function stripLineBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}
