import { NextResponse } from "next/server";
import { logActivity } from "@/server/activity";
import { clearPendingCookie, clearSessionCookie } from "@/server/auth/cookies";
import { checkSession, endSession, sessionCookieName } from "@/server/auth/session";
import { route } from "@/server/http/route";

/** Log out (PRD §9.1): ends the session on the server and clears the cookies. Works even if already logged out. */
export const POST = route({ access: "public" }, async ({ req }) => {
  const token = req.cookies.get(sessionCookieName())?.value;
  const check = await checkSession(token);
  await endSession(token);
  if (check.ok) {
    await logActivity({
      actorId: check.user.id,
      subjectUserId: check.user.id,
      action: "LOGOUT",
      details: "logged out",
    });
  }
  const res = NextResponse.json({ redirectTo: "/login" }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookie(res);
  clearPendingCookie(res);
  return res;
});
