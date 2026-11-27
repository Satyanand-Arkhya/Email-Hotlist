import { isValidEmail, normaliseEmail } from "./email-address";

export interface Mailbox {
  name: string;
  address: string;
}

/** Characters that could end or break a display name in a mail header. */
const UNSAFE_IN_NAME = /["<>\\\u0000-\u001f\u007f]/;

/**
 * Reads the sending address setting (MAIL_SYSTEM_FROM), e.g. `Arkhya Tech Email Portal <alerts@arkhyatech.com>`
 * or just `alerts@arkhyatech.com`. Returns null unless it is exactly one valid address with a plain name, so a
 * mistyped setting stops the app at start-up instead of producing broken or spoofable headers.
 */
export function parseMailbox(value: string): Mailbox | null {
  const v = value.trim();
  if (v.length === 0 || v.length > 320) return null;
  const open = v.indexOf("<");
  if (open === -1) {
    const address = normaliseEmail(v);
    return isValidEmail(address) ? { name: "", address } : null;
  }
  if (!v.endsWith(">") || open !== v.lastIndexOf("<") || v.indexOf(">") !== v.length - 1) return null;
  const name = v.slice(0, open).trim();
  const address = normaliseEmail(v.slice(open + 1, -1));
  if (name.length === 0 || name.length > 100 || UNSAFE_IN_NAME.test(name)) return null;
  if (name.includes(",") || name.includes("@")) return null; // would read as a second address
  return isValidEmail(address) ? { name, address } : null;
}

/** Domains reserved for testing and documentation; never valid as a real sender (RFC 2606 / 6761). */
export function isReservedDomain(address: string): boolean {
  const domain = address.slice(address.lastIndexOf("@") + 1);
  return /(^|\.)(test|example|invalid|localhost|local)$/.test(domain) || /(^|\.)example\.(com|net|org)$/.test(domain);
}
