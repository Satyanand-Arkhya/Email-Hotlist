import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { homeFor } from "./cookies";
import { checkSession, sessionCookieName, type SessionCheck, type SignedInUser } from "./session";

/** Session check for pages, once per request (React cache). The same rules as API routes apply. */
export const currentSession = cache(async (): Promise<SessionCheck> => {
  const jar = await cookies();
  return checkSession(jar.get(sessionCookieName())?.value);
});

/**
 * For every signed-in page: sends people who aren't signed in to the login page (with the inactive message
 * when that is the reason), and people with the wrong role to their own home page.
 */
export async function requireUser(role?: Role): Promise<SignedInUser> {
  const s = await currentSession();
  if (!s.ok) redirect(s.reason === "inactive" ? "/login?reason=inactive" : "/login");
  if (role && s.user.role !== role) redirect(homeFor(s.user.role));
  return s.user;
}
