"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/auth/form-parts";
import { Popup } from "@/components/data/popup";
import { postJson } from "@/lib/api-client";

/** New mailing list: just a category name (unique among my lists). The list then opens in its popup. */
export function NewListPopup({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | undefined>();

  function close() {
    setName("");
    setError(null);
    setField(undefined);
    onClose();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setField(undefined);
    const res = await postJson<{ id: string }>("/api/mailing-lists", { categoryName: name });
    setBusy(false);
    if (res.ok) {
      setName("");
      onCreated(res.data.id);
      return;
    }
    if (res.error.fields?.categoryName) setField(res.error.fields.categoryName);
    else setError(res.error.message);
  }

  return (
    <Popup
      open={open}
      onClose={close}
      title="New mailing list"
      description="Give it a category name, for example Java Developers."
    >
      <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Field
          label="Category name"
          name="categoryName"
          required
          maxLength={100}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={field}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} aria-busy={busy}>
            {busy ? "Creating…" : "Create"}
          </Button>
        </div>
      </form>
    </Popup>
  );
}
