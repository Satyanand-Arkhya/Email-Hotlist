import { db } from "@/server/db";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { redis } from "@/server/redis";

/** For Docker / load balancer health checks. Says only "ok" or "unavailable" — no versions or details. */
export const GET = route({ access: "public" }, async () => {
  try {
    await Promise.all([db.$queryRaw`select 1`, redis().ping()]);
    return json({ status: "ok" });
  } catch {
    return json({ status: "unavailable" }, { status: 503 });
  }
});
