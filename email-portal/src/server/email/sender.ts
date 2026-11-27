import "server-only";
import { env } from "../env";
import { SimulatedSender } from "./simulated";
import { SmtpSender } from "./smtp";
import type { EmailSender } from "./types";

export * from "./types";

/**
 * One interface for every way the portal sends email (PRD §7, §9.2). Development and tests use SMTP to Mailpit
 * (optionally "simulated", which adds test outcomes by domain and signed test bounce reports); the production
 * provider's API is added later as another implementation, chosen with EMAIL_PROVIDER.
 */
let sender: EmailSender | undefined;

export function emailSender(): EmailSender {
  if (!sender) {
    const e = env();
    switch (e.EMAIL_PROVIDER) {
      case "smtp":
        sender = new SmtpSender();
        break;
      case "simulated":
        sender = new SimulatedSender(new SmtpSender(), e.WEBHOOK_SECRET!);
        break;
    }
  }
  return sender;
}
