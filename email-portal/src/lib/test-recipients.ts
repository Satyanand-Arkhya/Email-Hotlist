import { isValidEmail, normaliseEmail } from "./email-address";

/**
 * Test mode (SEND_TEST_ALLOWLIST): while trying real sending, only these addresses — or every address at
 * `@domain` — can receive postings. Example: `alice@arkhyatech.com, bob@arkhyatech.com, @arkhyatech.com`.
 */
export interface Allowlist {
  addresses: ReadonlySet<string>;
  domains: ReadonlySet<string>;
}

const MAX_ENTRIES = 50;

/** Null when any entry is not a valid address or @domain (the setting is then refused at start-up). */
export function parseAllowlist(value: string): Allowlist | null {
  const entries = value
    .split(",")
    .map((s) => normaliseEmail(s))
    .filter(Boolean);
  if (entries.length === 0 || entries.length > MAX_ENTRIES) return null;
  const addresses = new Set<string>();
  const domains = new Set<string>();
  for (const e of entries) {
    if (e.startsWith("@")) {
      if (!isValidEmail(`x${e}`)) return null;
      domains.add(e.slice(1));
    } else {
      if (!isValidEmail(e)) return null;
      addresses.add(e);
    }
  }
  return { addresses, domains };
}

export function isAllowed(email: string, list: Allowlist): boolean {
  const e = normaliseEmail(email);
  return list.addresses.has(e) || list.domains.has(e.slice(e.lastIndexOf("@") + 1));
}
