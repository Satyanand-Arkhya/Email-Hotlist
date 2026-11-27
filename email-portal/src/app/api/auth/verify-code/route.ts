import { NextResponse } from "next/server";
import { z } from "zod";
import { clearPendingCookie, homeFor, pendingCookieName, setSessionCookie } from "@/server/auth/cookies";
import { verifyCode } from "@/server/auth/login";
import { ApiError, errorResponse } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { sixDigitCode } from "@/lib/validation";

/** Step 2 of sign-in (PRD §9.1): check the emailed code, then start the session. */
export const POST = route(
  { access: "public", body: z.object({ code: sixDigitCode }), maxBodyBytes: 1024 },
  async ({ req, body, ip }) => {
    try {
      const { token, expiresAt, user } = await verifyCode({
        pendingToken: req.cookies.get(pendingCookieName())?.value,
        code: body.code,
        ip,
        userAgent: req.headers.get("user-agent"),
      });
      const res = NextResponse.json({ redirectTo: homeFor(user.role) }, { headers: { "Cache-Control": "no-store" } });
      clearPendingCookie(res);
      setSessionCookie(res, token, expiresAt);
      return res;
    } catch (err) {
      // When the sign-in can't continue, also drop the pending cookie so the person starts again cleanly.
      if (err instanceof ApiError && ["too_many_codes", "sign_in_again", "inactive"].includes(err.code)) {
        const res = NextResponse.json(await errorResponse(err).json(), {
          status: err.status,
          headers: { "Cache-Control": "no-store" },
        });
        clearPendingCookie(res);
        return res;
      }
      throw err;
    }
  },
);
