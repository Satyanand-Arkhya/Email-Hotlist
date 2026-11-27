import { adminListDetail } from "@/server/admin/lists";
import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";

/** One mailing list (view only): owner, Deleted note, counts. Its addresses, emails and removed addresses are sub-routes. */
export const GET = route({ access: "admin" }, async ({ params }) =>
  json(await adminListDetail(idParam(params, "That mailing list"))),
);
