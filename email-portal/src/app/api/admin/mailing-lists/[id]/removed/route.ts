import { LIST_ADDRESS_SORTS, adminListAddresses } from "@/server/admin/lists";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";

/** Addresses the owner removed from the list, with dates (view only). */
export const GET = route(
  { access: "admin", query: listQuery(LIST_ADDRESS_SORTS, "removedAt") },
  async ({ params, query }) => json(await adminListAddresses(idParam(params, "That mailing list"), true, query)),
);
