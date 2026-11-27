import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { ADDRESS_SORTS, listBouncedAddresses } from "@/server/queries/postings";

/** Bounced addresses across all users, or one user (Admin Status › Bounced; Bounced tab of the user popup). */
export const GET = route(
  {
    access: "admin",
    query: listQuery(ADDRESS_SORTS, "date").extend({ userId: z.uuid("Choose a valid user.").optional() }),
  },
  async ({ query }) => json(await listBouncedAddresses(query)),
);
