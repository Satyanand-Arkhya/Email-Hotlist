import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { ADDRESS_SORTS, listBouncedAddresses } from "@/server/queries/postings";

/** My bounced addresses (Status › Bounced): one row per address per posting per list it bounced on. */
export const GET = route({ access: "user", query: listQuery(ADDRESS_SORTS, "date") }, async ({ query, user }) =>
  json(await listBouncedAddresses({ ...query, userId: user!.id })),
);
