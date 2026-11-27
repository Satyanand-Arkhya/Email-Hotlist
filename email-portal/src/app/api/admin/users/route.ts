import { z } from "zod";
import { USER_SORTS, addUser, listUsers } from "@/server/admin/users";
import { json } from "@/server/http/errors";
import { listQuery } from "@/server/http/list-query";
import { route } from "@/server/http/route";
import { emailField, personName } from "@/lib/validation";

/** Admin › Users list (PRD §9.1): status, number of mailing lists, total emails, last active. */
export const GET = route({ access: "admin", query: listQuery(USER_SORTS, "name") }, async ({ query }) =>
  json(await listUsers(query)),
);

/** Add user from name and email only (Save & send): created Active, login details emailed at once. */
export const POST = route(
  { access: "admin", body: z.object({ name: personName, email: emailField }), maxBodyBytes: 4096 },
  async ({ body, user }) => json(await addUser(user!.id, body), { status: 201 }),
);
