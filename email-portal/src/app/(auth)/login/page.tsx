import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { homeFor } from "@/server/auth/cookies";
import { currentSession } from "@/server/auth/current-user";

export const metadata = { title: "Sign in · Arkhya Tech Email Portal" };

/** Messages shown when another screen sends the person back here. Only known keys are used (no text from the URL). */
const NOTICES: Record<string, { kind: "error" | "info"; text: string }> = {
  inactive: { kind: "error", text: "Your account is inactive. Ask your admin to make it Active again." },
  too_many_codes: { kind: "error", text: "Too many wrong codes. Please sign in again." },
  sign_in_again: { kind: "error", text: "Your sign-in has expired. Please sign in again." },
  signed_out: { kind: "info", text: "You have been signed out." },
  password_changed: { kind: "info", text: "Your password has been changed. Sign in with your new password." },
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const session = await currentSession();
  if (session.ok) redirect(homeFor(session.user.role));
  const { reason } = await searchParams;
  const notice = typeof reason === "string" ? NOTICES[reason] : undefined;
  return <LoginForm notice={notice} />;
}
