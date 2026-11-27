import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { postingDetail } from "@/server/queries/postings";

/** Admin: one email from any user — message, mailing lists and counts (view only). */
export const GET = route({ access: "admin" }, async ({ params }) =>
  json(await postingDetail(idParam(params, "That email"))),
);
