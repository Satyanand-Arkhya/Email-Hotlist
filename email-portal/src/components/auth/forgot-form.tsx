"use client";

import Link from "next/link";
import { useState } from "react";
import { postJson } from "@/lib/api-client";
import { AuthHeading, Field, FormMessage, SubmitButton, linkClass } from "./form-parts";

/** Forgot password (PRD F2): always the same answer, whether or not the address has an account. */
export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await postJson<{ message: string }>("/api/auth/forgot-password", { email });
    setBusy(false);
    if (res.ok) setDone(res.data.message);
    else setError(res.error.fields?.email ?? res.error.message);
  }

  return (
    <>
      <AuthHeading title="Forgot your password?">
        Enter your email address and we&apos;ll send you a link to set a new password.
      </AuthHeading>
      {done ? <FormMessage kind="info">{done}</FormMessage> : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {!done ? (
        <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Field
            label="Email address"
            type="email"
            name="email"
            autoComplete="username"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <SubmitButton busy={busy}>{busy ? "Sending…" : "Send reset link"}</SubmitButton>
        </form>
      ) : null}
      <Link href="/login" className={`self-start ${linkClass}`}>
        Back to sign in
      </Link>
    </>
  );
}
