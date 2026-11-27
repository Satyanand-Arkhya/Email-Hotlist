import { z } from "zod";
import { FORGOT_ANSWER, requestPasswordReset } from "@/server/auth/password-reset";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { emailField } from "@/lib/validation";

/** Forgot password (PRD §9.1): always the same answer, whether or not the address has an account. */
export const POST = route(
  { access: "public", body: z.object({ email: emailField }), maxBodyBytes: 1024 },
  async ({ body, ip }) => {
    await requestPasswordReset({ email: body.email, ip });
    return json({ message: FORGOT_ANSWER });
  },
);
