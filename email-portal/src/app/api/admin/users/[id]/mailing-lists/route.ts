import { USER_LIST_SORTS, userMailingLists } from "@/server/admin/users";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";

/** Mailing lists tab: all of the user's lists, deleted ones included (marked Deleted). View only. */
export const GET = route({ access: "admin", query: listQuery(USER_LIST_SORTS, "name") }, async ({ params, query }) =>
  json(await userMailingLists(idParam(params, "That user"), query)),
);
