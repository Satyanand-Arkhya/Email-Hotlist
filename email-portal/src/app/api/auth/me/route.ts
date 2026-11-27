import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";

/** The signed-in person's name, email and role (account menu; From fields on Posting). */
export const GET = route({ access: "signed-in" }, async ({ user }) => {
  const { name, email, role } = user!;
  return json({ name, email, role });
});
