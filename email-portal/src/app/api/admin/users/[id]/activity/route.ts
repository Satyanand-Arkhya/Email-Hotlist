import { ACTIVITY_SORTS, userActivity } from "@/server/admin/users";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";

/** Activity tab: everything done by or to the user, newest first. Entries can't be changed (no PATCH/DELETE). */
export const GET = route(
  { access: "admin", query: listQuery(ACTIVITY_SORTS, "createdAt") },
  async ({ params, query }) => json(await userActivity(idParam(params, "That user"), query)),
);
