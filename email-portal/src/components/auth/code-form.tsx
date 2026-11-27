"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/api-client";
import { AuthHeading, Field, FormMessage, SubmitButton, linkClass } from "./form-parts";

const BACK_TO_LOGIN = new Set(["too_many_codes", "sign_in_again", "inactive"]);

/** Sign in, step 2 (PRD F1, §4.2 Sign-in code): the 6-digit code that was emailed. */
export function CodeForm({ email }: { email: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const res = await postJson<{ redirectTo: string }>("/api/auth/verify-code", { code });
    if (res.ok) {
      router.replace(res.data.redirectTo);
      router.refresh();
      return;
    }
    setBusy(false);
    setCode("");
    if (BACK_TO_LOGIN.has(res.error.code)) {
      router.replace(`/login?reason=${res.error.code}`);
      return;
    }
    setMessage({ kind: "error", text: res.error.fields?.code ?? res.error.message });
  }

  async function resend() {
    setMessage(null);
    const res = await postJson("/api/auth/resend-code");
    if (res.ok) {
      setCode("");
      setMessage({ kind: "info", text: `We've emailed a new code to ${email}. The previous code no longer works.` });
    } else if (BACK_TO_LOGIN.has(res.error.code)) {
      router.replace(`/login?reason=${res.error.code}`);
    } else {
      setMessage({ kind: "error", text: res.error.message });
    }
  }

  async function backToSignIn() {
    await postJson("/api/auth/logout");
    router.replace("/login");
  }

  return (
    <>
      <AuthHeading title="Enter your sign-in code">
        We emailed a 6-digit code to <strong className="text-[#15171c]">{email}</strong>. It expires in 10 minutes.
      </AuthHeading>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Field
          label="Sign-in code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="h-12 border-[#d5dbe5] bg-white text-center font-mono text-2xl tracking-[0.5em]"
        />
        <SubmitButton busy={busy}>{busy ? "Checking…" : "Verify and sign in"}</SubmitButton>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={resend} className={linkClass}>
          Resend code
        </button>
        <button type="button" onClick={backToSignIn} className={linkClass}>
          Back to sign in
        </button>
      </div>
    </>
  );
}
