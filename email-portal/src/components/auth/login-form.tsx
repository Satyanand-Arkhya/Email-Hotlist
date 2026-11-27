"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/api-client";
import { AuthHeading, Field, FormMessage, PasswordField, SubmitButton, linkClass } from "./form-parts";

/** Sign in, step 1 (PRD F1): email and password. On success the code screen opens. */
export function LoginForm({ notice }: { notice?: { kind: "error" | "info"; text: string } }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    const res = await postJson<{ next: string }>("/api/auth/login", { email, password });
    if (res.ok) {
      router.push("/login/code");
      return;
    }
    setBusy(false);
    setPassword("");
    if (res.error.fields) setFields(res.error.fields);
    else setError(res.error.message);
  }

  return (
    <>
      <AuthHeading title="Arkhya Tech Email Portal">Sign in to send emails to your mailing lists.</AuthHeading>
      {notice && !error ? <FormMessage kind={notice.kind}>{notice.text}</FormMessage> : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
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
          error={fields.email}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          required
          maxLength={256}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fields.password}
        />
        <Link href="/forgot-password" className={`-mt-1.5 self-end ${linkClass}`}>
          Forgot password?
        </Link>
        <SubmitButton busy={busy}>{busy ? "Signing in…" : "Sign in"}</SubmitButton>
      </form>
    </>
  );
}
