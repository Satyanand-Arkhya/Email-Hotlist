"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { postJson } from "@/lib/api-client";
import { AuthHeading, FormMessage, PasswordField, SubmitButton, linkClass } from "./form-parts";

const MIN = 10;
const MAX = 256;

/** Reads the token from the URL fragment (#token=…), then removes it from the address bar and history. */
function useResetToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const t = new URLSearchParams(window.location.hash.slice(1)).get("token");
    window.history.replaceState(null, "", window.location.pathname);
    // Reading the browser-only URL fragment has to happen after mount; this runs once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(t && /^[A-Za-z0-9_-]{20,100}$/.test(t) ? t : null);
  }, []);
  return token;
}

/** Set password (PRD F2): new password twice; the link works once. */
export function ResetForm() {
  const router = useRouter();
  const token = useResetToken();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const f: Record<string, string> = {};
    if (password.length < MIN || password.length > MAX || password.trim() === "")
      f.password = `Use ${MIN}–${MAX} characters.`;
    // Comparing the two fields the person just typed in their own browser — not a secret check.
    // eslint-disable-next-line security/detect-possible-timing-attacks
    else if (password !== confirm) f.confirm = "The two passwords don't match.";
    setFields(f);
    if (Object.keys(f).length || !token) return;

    setBusy(true);
    const res = await postJson("/api/auth/reset-password", { token, password });
    if (res.ok) {
      router.replace("/login?reason=password_changed");
      return;
    }
    setBusy(false);
    if (res.error.fields?.password) setFields({ password: res.error.fields.password });
    else setError(res.error.message);
  }

  // Checks whether the link had a token at all (undefined = not read yet, null = missing); not a secret comparison.
  // eslint-disable-next-line security/detect-possible-timing-attacks
  if (token === undefined) return null;
  // eslint-disable-next-line security/detect-possible-timing-attacks
  if (token === null) {
    return (
      <>
        <AuthHeading title="Set a new password" />
        <FormMessage kind="error">
          This link is not complete. Open the link from the email again, or ask for a new one.
        </FormMessage>
        <Link href="/forgot-password" className={`self-start ${linkClass}`}>
          Ask for a new link
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Set a new password">
        Use {MIN} to {MAX} characters.
      </AuthHeading>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          required
          maxLength={MAX}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fields.password}
        />
        <PasswordField
          label="Confirm new password"
          name="confirm-password"
          autoComplete="new-password"
          required
          maxLength={MAX}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={fields.confirm}
        />
        <SubmitButton busy={busy}>{busy ? "Saving…" : "Set password"}</SubmitButton>
      </form>
      <Link href="/login" className={`self-start ${linkClass}`}>
        Back to sign in
      </Link>
    </>
  );
}
