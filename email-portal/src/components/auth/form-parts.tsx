"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Shared pieces for the sign-in screens, styled like the prototype (large fields, brand-blue button). */

export function AuthHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[2.1rem] leading-tight font-bold tracking-tight">{title}</h1>
      {children ? <p className="text-[#5a6170]">{children}</p> : null}
    </div>
  );
}

export function FormMessage({ kind, children }: { kind: "error" | "info"; children: React.ReactNode }) {
  return (
    <Alert variant={kind === "error" ? "destructive" : "default"} role={kind === "error" ? "alert" : "status"}>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

interface FieldProps extends Omit<React.ComponentProps<typeof Input>, "id"> {
  label: string;
  error?: string;
}

export function Field({ label, error, ...input }: FieldProps) {
  const id = useId();
  const errId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="font-semibold">
        {label}
      </Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        className="h-12 border-[#d5dbe5] bg-white text-base"
        {...input}
      />
      {error ? (
        <p id={errId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PasswordField({ label, error, ...input }: FieldProps) {
  const id = useId();
  const errId = `${id}-error`;
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="font-semibold">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          className="h-12 border-[#d5dbe5] bg-white pr-12 text-base"
          {...input}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#5a6170] hover:text-[#15171c]"
        >
          {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </div>
      {error ? (
        <p id={errId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** false in the server HTML, true once React runs in the browser. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/**
 * Disabled until the page's script has loaded, so a form can never fall back to a plain browser submission
 * (which could put typed values such as a password into a URL). While the only submit button is disabled,
 * pressing Enter doesn't submit either.
 */
export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  const ready = useHydrated();
  return (
    <Button
      type="submit"
      disabled={busy || !ready}
      aria-busy={busy}
      className="h-[50px] rounded-lg bg-[var(--brand-blue)] text-[1.05rem] text-white hover:bg-[var(--brand-blue-hover)]"
    >
      {children}
    </Button>
  );
}

export const linkClass =
  "font-semibold text-[var(--brand-blue)] underline underline-offset-[3px] hover:text-[var(--brand-blue-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 rounded-sm";
