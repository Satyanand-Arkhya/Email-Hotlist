import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { env } from "../env";
import {
  PermanentSendError,
  RecipientRejectedError,
  TemporarySendError,
  stripLineBreaks,
  type EmailSender,
  type OutgoingEmail,
  type SendResult,
} from "./types";
import { systemMailbox } from "./system-mailbox";
import { MicrosoftTokenError, MicrosoftTokenProvider } from "./microsoft-token";

/**
 * SMTP: Mailpit in development; Microsoft 365 (smtp.office365.com:587, STARTTLS) or another provider for real sending.
 * Only catches addresses the receiving server rejects straight away (PRD 9.2).
 */
export class SmtpSender implements EmailSender {
  private readonly transport: Transporter;

  constructor() {
    const e = env();
    const loopback = ["127.0.0.1", "localhost"].includes(e.SMTP_HOST);
    let auth: SMTPTransport.Options["auth"];
    if (e.SMTP_AUTH === "oauth2-microsoft") {
      const tokens = new MicrosoftTokenProvider({
        tenantId: e.MS_TENANT_ID!,
        clientId: e.MS_CLIENT_ID!,
        clientSecret: e.MS_CLIENT_SECRET!,
      });
      auth = {
        type: "OAuth2",
        user: e.SMTP_USER,
        // Nodemailer asks for a token before signing in, and again with renew=true if Microsoft refuses it.
        provisionCallback: (_user, renew, callback) => {
          tokens.get(renew).then(
            (token) => callback(null, token),
            (err: unknown) => callback(err instanceof Error ? err : new Error("token error")),
          );
        },
      };
    } else if (e.SMTP_USER) {
      auth = { user: e.SMTP_USER, pass: e.SMTP_PASSWORD };
    }
    this.transport = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_SECURE,
      auth,
      // Never send credentials or mail over an unencrypted remote link: STARTTLS is required when not using
      // implicit TLS, the certificate is always checked, and nothing older than TLS 1.2 is accepted.
      requireTLS: !e.SMTP_SECURE && !loopback,
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true, servername: e.SMTP_HOST },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 60_000,
    } satisfies SMTPTransport.Options);
  }

  async send(m: OutgoingEmail): Promise<SendResult> {
    try {
      // Header values are structured fields; nodemailer encodes them, so line breaks can't add headers.
      const info = await this.transport.sendMail({
        from: m.from ?? systemMailbox(),
        to: m.to,
        replyTo: m.replyTo,
        subject: stripLineBreaks(m.subject),
        text: m.text,
        html: m.html,
      });
      return { messageId: String(info.messageId ?? "") };
    } catch (err) {
      throw classifySmtpError(err);
    }
  }
}

/** Turns an SMTP/network error into one of the three outcomes, with a message safe to show to the user. */
export function classifySmtpError(err: unknown): Error {
  const e = err as { responseCode?: number; code?: string; response?: string };
  const code = typeof e.responseCode === "number" ? e.responseCode : undefined;
  const text = String(e.response ?? "");
  if (err instanceof MicrosoftTokenError) return new TemporarySendError(err.message);
  if (e.code === "EAUTH") return new TemporarySendError("The mail server refused the login. Check the mail settings.");
  if (code !== undefined && code >= 500) {
    if (
      [550, 551, 553].includes(code) &&
      /5\.1\.[0-3]|does not exist|unknown user|no such user|user unknown/i.test(text)
    ) {
      return new RecipientRejectedError("NOT_FOUND", "Address does not exist");
    }
    return new PermanentSendError(`The recipient's mail server rejected the message (${code}).`);
  }
  if (code !== undefined && code >= 400) {
    return new TemporarySendError(`The recipient's mail server is busy (${code}). Try again later.`);
  }
  if (e.code === "ETIMEDOUT" || e.code === "ESOCKET" || e.code === "ECONNECTION" || e.code === "EDNS") {
    return new TemporarySendError("The mail server didn't respond. Try again later.");
  }
  return new TemporarySendError("Sending failed for an unexpected reason. Try again later.");
}
