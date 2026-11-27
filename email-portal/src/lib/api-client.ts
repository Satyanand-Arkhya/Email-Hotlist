/**
 * Browser-side helper for calling the portal's API. Same-origin only; JSON in and out.
 * Errors come back as { ok: false, error } with the server's safe message (never throws for 4xx/5xx).
 */
export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
  extra?: Record<string, string | number | boolean>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiErrorBody };

const NETWORK_ERROR: ApiErrorBody = {
  code: "network",
  message: "Couldn't reach the portal. Check your connection and try again.",
};

export async function apiRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: NETWORK_ERROR };
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON answer (for example a proxy error page).
  }
  if (res.ok) return { ok: true, data: data as T };
  const error = (data as { error?: ApiErrorBody } | null)?.error;
  return {
    ok: false,
    status: res.status,
    error:
      error && typeof error.message === "string"
        ? error
        : { code: "unknown", message: "Something went wrong. Please try again." },
  };
}

export const postJson = <T>(url: string, body?: unknown) => apiRequest<T>("POST", url, body ?? {});
