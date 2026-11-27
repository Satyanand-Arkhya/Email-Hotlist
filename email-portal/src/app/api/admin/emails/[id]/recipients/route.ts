import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { RECIPIENT_SORTS, postingDetail, postingRecipients } from "@/server/queries/postings";

/** Admin: each recipient of one email with status and error, a page at a time (view only). */
export const GET = route(
  {
    access: "admin",
    query: listQuery(RECIPIENT_SORTS, "email").extend({
      status: z.enum(["PENDING", "SENT", "FAILED", "BOUNCED"]).optional(),
    }),
  },
  async ({ params, query }) => {
    const id = idParam(params, "That email");
    await postingDetail(id);
    return json(await postingRecipients(id, query));
  },
);
