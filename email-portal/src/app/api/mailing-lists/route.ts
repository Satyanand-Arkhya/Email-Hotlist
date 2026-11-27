import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { MY_LIST_SORTS, createList, myLists } from "@/server/lists";
import { categoryName } from "@/lib/validation";

/** My mailing lists (PRD §9.1): name and number of addresses, with search, sort and pages. */
export const GET = route({ access: "user", query: listQuery(MY_LIST_SORTS, "name") }, async ({ query, user }) =>
  json(await myLists(user!.id, query)),
);

/** Create a mailing list (category name unique among my lists, any case). */
export const POST = route(
  { access: "user", body: z.object({ categoryName }), maxBodyBytes: 2048 },
  async ({ body, user }) => json(await createList(user!.id, body.categoryName), { status: 201 }),
);
