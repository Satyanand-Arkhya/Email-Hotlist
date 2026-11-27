import { NextResponse } from "next/server";
import { pendingCookieName, setPendingCookie } from "@/server/auth/cookies";
import { resendCode } from "@/server/auth/login";
import { route } from "@/server/http/route";

/** Email a new sign-in code for the pending sign-in; older codes stop working (PRD §9.1). */
export const POST = route({ access: "public" }, async ({ req }) => {
  const pendingToken = await resendCode(req.cookies.get(pendingCookieName())?.value);
  const res = NextResponse.json({ sent: true }, { headers: { "Cache-Control": "no-store" } });
  setPendingCookie(res, pendingToken);
  return res;
});
