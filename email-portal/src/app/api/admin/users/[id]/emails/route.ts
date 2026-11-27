import { idParam } from "@/server/http/params";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { userDetails } from "@/server/admin/users";
import { POSTING_SORTS, listPostings } from "@/server/queries/postings";

/** Emails tab of the user popup: the user's postings (sent and failed) with lists and counts. */
export const GET = route(
  { access: "admin", query: listQuery(POSTING_SORTS, "createdAt") },
  async ({ params, query }) => {
    const id = idParam(params, "That user");
    await userDetails(id); // 404 for unknown users and for Admin accounts
    return json(await listPostings({ ...query, userId: id, status: "all" }));
  },
);
