/**
 * Content-Security-Policy with a fresh nonce per request (PRD §5.1 security rules, SEC-031).
 *
 * - Scripts: only Next.js/React scripts carrying this request's nonce ('strict-dynamic' lets them load their chunks).
 * - <style> elements / stylesheets: our own files or nonce only.
 * - style="" attributes: allowed, because the email editor and the email view need colours and alignment.
 *   Attributes can't run code, and img-src/font-src/connect-src keep every request on our own site.
 * - No framing, no plugins, forms and links only to our own site.
 */
export interface CspOptions {
  nonce: string;
  isDev: boolean;
  https: boolean;
}

export function buildCsp({ nonce, isDev, https }: CspOptions): string {
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src-elem 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ];
  // Only over HTTPS: on a local http build this would break every asset request.
  if (https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** 128-bit random nonce, base64. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64");
}
