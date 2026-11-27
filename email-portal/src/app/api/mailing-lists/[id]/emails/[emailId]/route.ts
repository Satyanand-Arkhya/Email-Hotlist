import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { removeAddress } from "@/server/lists";

/** Remove an address (soft delete: hidden from me, kept on record, the Admin still sees it). */
export const DELETE = route({ access: "user" }, async ({ params, user }) => {
  await removeAddress(user!.id, idParam(params, "That mailing list"), idParam(params, "That address", "emailId"));
  return json({ removed: true });
});
