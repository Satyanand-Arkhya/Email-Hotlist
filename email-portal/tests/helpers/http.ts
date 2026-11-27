import { NextRequest } from "next/server";
import { randomInt } from "node:crypto";

export const APP = "http://localhost:3000";

type Handler = (req: NextRequest, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>;

export interface CallResult {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- test convenience for JSON answers
  /** Cookies the response set (value "" = cleared). */
  setCookies: Record<string, { value: string; raw: string }>;
}

/** A random public IPv4 per call unless given, so per-IP rate limits don't leak between tests. */
export const randomIp = () => `203.0.${randomInt(0, 255)}.${randomInt(1, 254)}`;

/**
 * Calls a route handler like a browser on the portal would: same-origin headers, JSON body, cookies.
 * Pass `origin` to simulate another site, `ip` to fix the client address.
 */
export async function call(
  handler: Handler,
  opts: {
    method?: string;
    path?: string;
    body?: unknown;
    rawBody?: string;
    cookies?: Record<string, string | undefined>;
    origin?: string | null;
    ip?: string;
    params?: Record<string, string>;
  } = {},
): Promise<CallResult> {
  const method = opts.method ?? "POST";
  const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? randomIp(), "user-agent": "vitest" };
  if (opts.origin !== null && method !== "GET") headers.origin = opts.origin ?? APP;
  const cookieHeader = Object.entries(opts.cookies ?? {})
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  if (cookieHeader) headers.cookie = cookieHeader;
  let body: string | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) body = JSON.stringify(opts.body);
  if (body !== undefined) headers["content-type"] = "application/json";

  const res = await handler(new NextRequest(APP + (opts.path ?? "/api/x"), { method, headers, body }), {
    params: Promise.resolve(opts.params ?? {}),
  });
  const setCookies: CallResult["setCookies"] = {};
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(";");
    const i = pair!.indexOf("=");
    setCookies[pair!.slice(0, i)] = { value: decodeURIComponent(pair!.slice(i + 1)), raw };
  }
  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed, setCookies };
}
