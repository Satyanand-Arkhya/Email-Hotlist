import { z } from "zod";
import { ADMIN_LIST_SORTS, listAllLists } from "@/server/admin/lists";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";

/** All mailing lists with owner and counts, including deleted ones (view only); optional user filter. */
export const GET = route(
  {
    access: "admin",
    query: listQuery(ADMIN_LIST_SORTS, "name").extend({ userId: z.uuid("Choose a valid user.").optional() }),
  },
  async ({ query }) => json(await listAllLists(query)),
);
