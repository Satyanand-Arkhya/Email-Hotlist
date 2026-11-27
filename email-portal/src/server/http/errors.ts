/**
 * Errors a route can throw on purpose. Each becomes a JSON response with a fixed shape:
 *   { "error": { "code": "...", "message": "...", "fields"?: { field: message } } }
 * Messages are written for the person using the portal and never contain internal details.
 */
export type ErrorCode =
  | "bad_request"
  | "unauthenticated"
  | "inactive"
  | "forbidden"
  | "not_found"
  | "method_not_allowed"
  | "conflict"
  | "payload_too_large"
  | "unsupported_media_type"
  | "validation_failed"
  | "rate_limited"
  | "wrong_code"
  | "code_expired"
  | "too_many_codes"
  | "sign_in_again"
  | "link_invalid"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthenticated: 401,
  inactive: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  validation_failed: 422,
  rate_limited: 429,
  wrong_code: 400,
  code_expired: 400,
  too_many_codes: 400,
  sign_in_again: 400,
  link_invalid: 400,
  internal: 500,
};

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
    readonly retryAfterSeconds?: number,
    /** Extra safe values for the screen, e.g. { triesLeft: 3 }. */
    readonly extra?: Record<string, string | number | boolean>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = STATUS[code];
  }
}

export const notFound = (what = "That item") => new ApiError("not_found", `${what} was not found.`);
export const forbidden = () => new ApiError("forbidden", "You don't have access to this.");
export const unauthenticated = () => new ApiError("unauthenticated", "Please sign in.");
export const inactive = () =>
  new ApiError("inactive", "Your account is inactive. Ask your admin to make it Active again.");
export const tooManyAttempts = (retryAfterSeconds: number) =>
  new ApiError("rate_limited", "Too many attempts. Try again in a few minutes.", undefined, retryAfterSeconds);

const NO_STORE = { "Cache-Control": "no-store" } as const;

export function errorResponse(err: ApiError): Response {
  const headers: Record<string, string> = { ...NO_STORE };
  if (err.retryAfterSeconds) headers["Retry-After"] = String(Math.ceil(err.retryAfterSeconds));
  return Response.json(
    {
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
        ...(err.extra ? { extra: err.extra } : {}),
      },
    },
    { status: err.status, headers },
  );
}

export function json(data: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(data, { status: init.status ?? 200, headers: { ...NO_STORE, ...init.headers } });
}
