import { z } from "zod";
import { updateUser, userDetails } from "@/server/admin/users";
import { json } from "@/server/http/errors";
import { idParam } from "@/server/http/params";
import { route } from "@/server/http/route";
import { emailField, personName } from "@/lib/validation";

/** One user's info, last active and totals (user popup). */
export const GET = route({ access: "admin" }, async ({ params }) =>
  json(await userDetails(idParam(params, "That user"))),
);

/** Edit name / email, or make Active / Inactive (Inactive ends their sessions at once). */
export const PATCH = route(
  {
    access: "admin",
    body: z
      .object({ name: personName.optional(), email: emailField.optional(), isActive: z.boolean().optional() })
      .refine((b) => b.name !== undefined || b.email !== undefined || b.isActive !== undefined, "Nothing to change."),
    maxBodyBytes: 4096,
  },
  async ({ params, body, user }) => json(await updateUser(user!.id, idParam(params, "That user"), body)),
);
