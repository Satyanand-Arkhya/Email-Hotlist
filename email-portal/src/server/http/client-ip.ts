import { isIP } from "node:net";

/**
 * The client's IP address, for rate limits and session records.
 *
 * Next.js only fills X-Forwarded-For with the socket address when the client didn't send one, so
 * a client-supplied value can't be trusted on its own. Behind `hops` trusted reverse proxies, each proxy
 * appends the address it saw; the real client is the entry `hops` places from the right. Anything further
 * left was written by the client and is ignored.
 *
 * With hops = 0 (no proxy; local only) the value is best-effort. Production requires hops ≥ 1 (env check).
 */
export function clientIp(headers: Headers, hops: number): string {
  const parts = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = hops >= 1 ? parts[parts.length - hops] : parts[parts.length - 1];
  const ip = (candidate ?? "").replace(/^::ffff:/, "");
  return isIP(ip) ? ip : "unknown";
}
