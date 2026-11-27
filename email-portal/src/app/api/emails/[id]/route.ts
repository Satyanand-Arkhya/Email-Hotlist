import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { postingDetail } from "@/server/queries/postings";

/** One of my emails: message, mailing lists and counts (only the owner can open it). */
export const GET = route({ access: "user" }, async ({ params, user }) =>
  json(await postingDetail(idParam(params, "That email"), user!.id)),
);
