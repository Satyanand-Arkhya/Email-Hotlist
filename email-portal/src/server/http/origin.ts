/**
 * Cross-site request forgery guard for requests that change data (POST, PUT, PATCH, DELETE).
 * Together with the SameSite=Strict session cookie (PRD §5.1, SEC-011/012):
 * - Sec-Fetch-Site, when the browser sends it, must be "same-origin".
 * - Origin must equal the portal's own origin; if a browser leaves Origin out, Referer must match instead.
 * - Requests with neither are refused.
 */
export const CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isSameOriginRequest(headers: Headers, appUrl: string): boolean {
  const expected = new URL(appUrl).origin;

  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;

  const origin = headers.get("origin");
  if (origin !== null) return origin === expected;

  const referer = headers.get("referer");
  if (referer === null) return false;
  try {
    return new URL(referer).origin === expected;
  } catch {
    return false;
  }
}
