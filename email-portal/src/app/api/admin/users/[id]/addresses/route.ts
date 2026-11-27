import { ADDRESS_LIST_SORTS, userAddresses } from "@/server/admin/users";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";

/** Every address across a user's mailing lists, with its list (opens from Total emails on the Users page). */
export const GET = route(
  { access: "admin", query: listQuery(ADDRESS_LIST_SORTS, "email") },
  async ({ params, query }) => json(await userAddresses(idParam(params, "That user"), query)),
);
