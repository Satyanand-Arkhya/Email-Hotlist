import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { checkSession, sessionCookieName, type SignedInUser } from "../auth/session";
import { env } from "../env";
import { logger } from "../logger";
import { clientIp } from "./client-ip";
import { ApiError, errorResponse, forbidden, inactive, unauthenticated } from "./errors";
import { CHANGING_METHODS, isSameOriginRequest } from "./origin";

/**
 * Who may call a route (PRD §5.1):
 * - public:    no session needed (sign-in steps, webhooks with their own signature check)
 * - signed-in: any Active signed-in person
 * - admin:     the Admin only
 * - user:      Users only — the Admin is view-only and can't act as a user (send, edit lists)
 */
export type Access = "public" | "signed-in" | "admin" | "user";

export interface RouteContext<TBody, TQuery> {
  req: NextRequest;
  body: TBody;
  query: TQuery;
  params: Record<string, string>;
  ip: string;
  /** Set for every access level except "public". */
  user: SignedInUser | null;
}

export interface RouteOptions<B extends z.ZodType | undefined, Q extends z.ZodType | undefined> {
  access: Access;
  body?: B;
  query?: Q;
  /** Largest accepted request body (default 64 KB). A function is read on each request (e.g. from settings). */
  maxBodyBytes?: number | (() => number);
  /** Skip the same-site check (only for server-to-server webhooks that verify their own signature). */
  allowCrossSite?: boolean;
}

type Infer<T> = T extends z.ZodType ? z.infer<T> : undefined;

const DEFAULT_MAX_BODY = 64 * 1024;

/** Turns Zod problems into { field: message } without echoing the submitted values. */
function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}

async function readJsonBody(req: NextRequest, maxBytes: number): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) {
    throw new ApiError("unsupported_media_type", "Send the request as JSON.");
  }
  const text = await readRawBody(req, maxBytes);
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError("bad_request", "The request body is not valid JSON.");
  }
}

/**
 * Reads the request body as text, stopping as soon as it passes `maxBytes` (413). Content-Length is checked
 * first but never trusted on its own. Also used by webhooks, which must verify a signature over the exact bytes.
 */
export async function readRawBody(req: Request, maxBytes: number): Promise<string> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new ApiError("payload_too_large", "The request is too large.");
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError("payload_too_large", "The request is too large.");
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Wraps a route handler with the checks every API route needs, in this order:
 * same-site check (changing requests) → session + Active → role → body/query validation → handler.
 * Unexpected errors are logged and answered with a generic 500 that reveals nothing internal.
 */
export function route<B extends z.ZodType | undefined = undefined, Q extends z.ZodType | undefined = undefined>(
  options: RouteOptions<B, Q>,
  handler: (ctx: RouteContext<Infer<B>, Infer<Q>>) => Promise<Response>,
) {
  return async (req: NextRequest, segment?: { params?: Promise<Record<string, string | string[]> | undefined> }) => {
    try {
      const e = env();
      if (CHANGING_METHODS.has(req.method) && !options.allowCrossSite && !isSameOriginRequest(req.headers, e.APP_URL)) {
        throw forbidden();
      }

      let user: SignedInUser | null = null;
      if (options.access !== "public") {
        const check = await checkSession(req.cookies.get(sessionCookieName())?.value);
        if (!check.ok) throw check.reason === "inactive" ? inactive() : unauthenticated();
        user = check.user;
        if (options.access === "admin" && user.role !== "ADMIN") throw forbidden();
        if (options.access === "user" && user.role !== "USER") throw forbidden();
      }

      // Routes without [segments] get no params from Next.js (undefined), so default to none.
      const rawParams = (await segment?.params) ?? {};
      const params = Object.fromEntries(
        Object.entries(rawParams).map(([k, v]) => [k, Array.isArray(v) ? v.join("/") : v]),
      );

      let query: unknown = undefined;
      if (options.query) {
        const parsed = options.query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
        if (!parsed.success)
          throw new ApiError("validation_failed", "Some values are not valid.", fieldErrors(parsed.error));
        query = parsed.data;
      }

      let body: unknown = undefined;
      if (options.body) {
        const limit = typeof options.maxBodyBytes === "function" ? options.maxBodyBytes() : options.maxBodyBytes;
        const raw = await readJsonBody(req, limit ?? DEFAULT_MAX_BODY);
        const parsed = options.body.safeParse(raw);
        if (!parsed.success)
          throw new ApiError("validation_failed", "Some values are not valid.", fieldErrors(parsed.error));
        body = parsed.data;
      }

      return await handler({
        req,
        body: body as Infer<B>,
        query: query as Infer<Q>,
        params,
        ip: clientIp(req.headers, e.TRUSTED_PROXY_HOPS),
        user,
      });
    } catch (err) {
      if (err instanceof ApiError) return errorResponse(err);
      logger().error({ err, method: req.method, path: req.nextUrl.pathname }, "unhandled route error");
      return errorResponse(new ApiError("internal", "Something went wrong. Please try again."));
    }
  };
}
