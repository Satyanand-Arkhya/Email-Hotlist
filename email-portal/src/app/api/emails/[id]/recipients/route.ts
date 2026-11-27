import { z } from "zod";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { RECIPIENT_SORTS, postingDetail, postingRecipients } from "@/server/queries/postings";

/** Each recipient of one of my emails with status and error, a page at a time; the counts filter by status. */
export const GET = route(
  {
    access: "user",
    query: listQuery(RECIPIENT_SORTS, "email").extend({
      status: z.enum(["PENDING", "SENT", "FAILED", "BOUNCED"]).optional(),
    }),
  },
  async ({ params, query, user }) => {
    const id = idParam(params, "That email");
    await postingDetail(id, user!.id); // 404 unless it's mine
    return json(await postingRecipients(id, query));
  },
);
