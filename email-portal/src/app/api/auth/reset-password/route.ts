import { z } from "zod";
import { resetPassword } from "@/server/auth/password-reset";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";

/** Set a new password with a reset link (PRD §9.1). Works once; ends every session of that person. */
export const POST = route(
  {
    access: "public",
    body: z.object({
      token: z.string().min(1, "This link is not complete.").max(100, "This link is not valid."),
      password: z.string({ error: "Enter a new password." }).max(1024, "Use 10–256 characters."),
    }),
    maxBodyBytes: 4096,
  },
  async ({ body }) => {
    await resetPassword(body);
    return json({ message: "Your password has been changed. Sign in with your new password." });
  },
);
