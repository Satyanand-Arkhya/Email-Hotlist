import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CodeForm } from "@/components/auth/code-form";
import { homeFor, pendingCookieName } from "@/server/auth/cookies";
import { currentSession } from "@/server/auth/current-user";
import { pendingEmail } from "@/server/auth/login";

export const metadata = { title: "Enter your sign-in code · Arkhya Tech Email Portal" };

/** Only reachable after a correct email and password; the address comes from the server, never the URL. */
export default async function CodePage() {
  const session = await currentSession();
  if (session.ok) redirect(homeFor(session.user.role));
  const jar = await cookies();
  const email = await pendingEmail(jar.get(pendingCookieName())?.value);
  if (!email) redirect("/login?reason=sign_in_again");
  return <CodeForm email={email} />;
}
