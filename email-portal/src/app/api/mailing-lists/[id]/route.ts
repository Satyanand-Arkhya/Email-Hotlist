import { z } from "zod";
import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { deleteList, listSummary, renameList } from "@/server/lists";
import { categoryName } from "@/lib/validation";

const what = "That mailing list";

/** One of my mailing lists (popup). Other people's or deleted lists: 404. */
export const GET = route({ access: "user" }, async ({ params, user }) =>
  json(await listSummary(user!.id, idParam(params, what))),
);

/** Rename. */
export const PATCH = route(
  { access: "user", body: z.object({ categoryName }), maxBodyBytes: 2048 },
  async ({ params, body, user }) => json(await renameList(user!.id, idParam(params, what), body.categoryName)),
);

/** Delete (soft delete: hidden from me, kept on record, still shown to the Admin). */
export const DELETE = route({ access: "user" }, async ({ params, user }) => {
  await deleteList(user!.id, idParam(params, what));
  return json({ deleted: true });
});
