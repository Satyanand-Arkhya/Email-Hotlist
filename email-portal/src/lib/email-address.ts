/**
 * The one standard form for stored email addresses (PRD §5.2): trimmed and lower case.
 * Full parsing of pasted/CSV input ("Name <email>", mailto:, punctuation) is added in Phase 5.
 */
export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

// Simple, non-nested patterns only (no catastrophic backtracking / ReDoS).
const LOCAL_PART = /^[a-z0-9._%+'-]{1,64}$/;
const DOMAIN_LABEL = /^[a-z0-9-]{1,63}$/;
const TOP_LEVEL = /^[a-z]{2,63}$/;

/** Plain ASCII address within the standard limits (64 before @, 254 total), PRD §5.2 field limits. */
export function isValidEmail(email: string): boolean {
  if (email.length === 0 || email.length > 254) return false;
  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return false;

  const local = email.slice(0, at);
  if (!LOCAL_PART.test(local) || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;

  const labels = email.slice(at + 1).split(".");
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1]!;
  if (!TOP_LEVEL.test(tld)) return false;
  return labels.every((l) => DOMAIN_LABEL.test(l) && !l.startsWith("-") && !l.endsWith("-"));
}
