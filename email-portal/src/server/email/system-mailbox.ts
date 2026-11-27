import "server-only";
import { env } from "../env";
import { type Mailbox, parseMailbox } from "@/lib/mailbox";

/** The portal's sending address from MAIL_SYSTEM_FROM (already checked at start-up), as structured fields. */
export function systemMailbox(): Mailbox {
  const m = parseMailbox(env().MAIL_SYSTEM_FROM);
  if (!m) throw new Error("MAIL_SYSTEM_FROM is not a valid address"); // unreachable: the settings check refuses it
  return m;
}
