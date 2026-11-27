import { redirect } from "next/navigation";
import { homeFor } from "@/server/auth/cookies";
import { currentSession } from "@/server/auth/current-user";

/** "/" sends signed-in people to their home page (Admin → Dashboard, User → My mailing lists), others to sign in. */
export default async function Home() {
  const session = await currentSession();
  redirect(session.ok ? homeFor(session.user.role) : "/login");
}
