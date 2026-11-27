"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popup } from "@/components/data/popup";
import { Field, FormMessage } from "@/components/auth/form-parts";
import { postJson } from "@/lib/api-client";

/**
 * Admin – Add User (PRD F3, §4.2): only Name and Email, and a Save & send button. The user is created Active and
 * the login details are emailed at once; a confirmation shows they were sent.
 */
export function AddUserPopup({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ name: string; email: string } | null>(null);

  function close() {
    setName("");
    setEmail("");
    setError(null);
    setFields({});
    setDone(null);
    onClose();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    const res = await postJson<{ name: string; email: string }>("/api/admin/users", { name, email });
    setBusy(false);
    if (res.ok) {
      setDone(res.data);
      onAdded();
      return;
    }
    if (res.error.fields) setFields(res.error.fields);
    else setError(res.error.message);
  }

  return (
    <Popup
      open={open}
      onClose={close}
      title="Add user"
      description="The user is created Active and emailed their login details."
    >
      {done ? (
        <div className="flex flex-col gap-4">
          <FormMessage kind="info">
            {done.name} was added. Their login details (email address and password) were emailed to {done.email}.
          </FormMessage>
          <Button onClick={close} className="self-end">
            Close
          </Button>
        </div>
      ) : (
        <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Field
            label="Name"
            name="name"
            autoComplete="off"
            required
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fields.name}
          />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy} aria-busy={busy}>
              <Send aria-hidden />
              {busy ? "Sending…" : "Save & send"}
            </Button>
          </div>
        </form>
      )}
    </Popup>
  );
}
