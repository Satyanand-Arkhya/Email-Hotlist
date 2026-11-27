import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { ADDRESS_SORTS, POSTING_SORTS, listFailedAddresses, listPostings } from "@/server/queries/postings";

const userId = z.uuid("Choose a valid user.").optional();

/**
 * Admin Status (PRD §9.1): All tab = every posting · Sent tab = reached at least one person or still sending ·
 * Failed tab = failed addresses, one per row. Optional userId filter (also feeds the user popup's Failed tab).
 */
export const GET = route(
  {
    access: "admin",
    query: z.union([
      listQuery(ADDRESS_SORTS, "date").extend({ status: z.literal("failed"), userId }),
      listQuery(POSTING_SORTS, "createdAt").extend({ status: z.enum(["all", "sent"]).default("all"), userId }),
    ]),
  },
  async ({ query }) => {
    if (query.status === "failed") return json(await listFailedAddresses(query));
    return json(await listPostings(query));
  },
);
