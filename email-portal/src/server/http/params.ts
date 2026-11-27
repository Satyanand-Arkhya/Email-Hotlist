import { notFound } from "./errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route's [id] must be a UUID; anything else is simply "not found" (no database error, no detail). */
export function idParam(params: Record<string, string>, what: string, key = "id"): string {
  const v = params[key] ?? "";
  if (!UUID.test(v)) throw notFound(what);
  return v.toLowerCase();
}
