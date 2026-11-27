import { z } from "zod";
import { isValidEmail, normaliseEmail } from "./email-address";

/** An email address field: trimmed, lower-cased, ASCII, within the standard limits (PRD §5.2). */
export const emailField = z
  .string({ error: "Enter your email address." })
  .max(254, "Enter a valid email address.")
  .transform(normaliseEmail)
  .refine((v) => v.length > 0, "Enter your email address.")
  .refine(isValidEmail, "Enter a valid email address.");

/** Password as typed at sign-in: only presence and a size cap here (the rules apply when a password is set). */
export const passwordInput = z
  .string({ error: "Enter your password." })
  .min(1, "Enter your password.")
  .max(256, "Email or password is incorrect.");

/** Control characters (line breaks, tabs, NUL…) are never allowed in names: they could break emails or screens. */
const CONTROL = /[\u0000-\u001f\u007f]/;

/** A person's name (PRD §5.2 field limits: 1–200 characters). */
export const personName = z
  .string({ error: "Enter a name." })
  // Checked on the raw value, so a line break is refused rather than silently turned into a space.
  .refine((v) => !CONTROL.test(v), "Use letters, numbers and normal punctuation only.")
  .transform((v) => v.trim().replace(/ {2,}/g, " "))
  .refine((v) => v.length > 0, "Enter a name.")
  .refine((v) => v.length <= 200, "Use at most 200 characters.");

/** A mailing list's category name (PRD §5.2: 1–100 characters, unique per user). */
export const categoryName = z
  .string({ error: "Enter a name for the mailing list." })
  .refine((v) => !CONTROL.test(v), "Use letters, numbers and normal punctuation only.")
  .transform((v) => v.trim().replace(/ {2,}/g, " "))
  .refine((v) => v.length > 0, "Enter a name for the mailing list.")
  .refine((v) => v.length <= 100, "Use at most 100 characters.");

/** Email subject (PRD §5.3: 1–200 characters, no line breaks). */
export const subjectField = z
  .string({ error: "Enter a subject." })
  .refine((v) => !CONTROL.test(v), "Use a single line without special characters.")
  .transform((v) => v.trim())
  .refine((v) => v.length > 0, "Enter a subject.")
  .refine((v) => v.length <= 200, "Use at most 200 characters.");

export const sixDigitCode = z
  .string({ error: "Enter the 6-digit code." })
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from the email.");
