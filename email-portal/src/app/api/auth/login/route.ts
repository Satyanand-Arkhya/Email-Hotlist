import { NextResponse } from "next/server";
import { z } from "zod";
import { setPendingCookie } from "@/server/auth/cookies";
import { startLogin } from "@/server/auth/login";
import { route } from "@/server/http/route";
import { emailField, passwordInput } from "@/lib/validation";

/** Step 1 of sign-in (PRD §9.1): email + password → a 6-digit code is emailed; no session yet. */
export const POST = route(
  { access: "public", body: z.object({ email: emailField, password: passwordInput }), maxBodyBytes: 4096 },
  async ({ body, ip }) => {
    const { pendingToken, email } = await startLogin({ ...body, ip });
    const res = NextResponse.json({ next: "code", email }, { headers: { "Cache-Control": "no-store" } });
    setPendingCookie(res, pendingToken);
    return res;
  },
);
