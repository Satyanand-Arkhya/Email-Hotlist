import { adminListEmails } from "@/server/admin/lists";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { POSTING_SORTS } from "@/server/queries/postings";

/** Emails sent to this mailing list (view only). */
export const GET = route({ access: "admin", query: listQuery(POSTING_SORTS, "createdAt") }, async ({ params, query }) =>
  json(await adminListEmails(idParam(params, "That mailing list"), query)),
);
