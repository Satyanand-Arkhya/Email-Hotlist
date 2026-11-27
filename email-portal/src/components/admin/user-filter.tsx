"use client";

import { useEffect, useState } from "react";
import { useResource } from "@/lib/use-list";

interface Option {
  id: string;
  name: string;
  email: string;
}

const MAX_OPTIONS = 50;

/**
 * "All users" or one user (PRD §4.2 Admin – Mailing lists / Status: user filter). Works for any number of users:
 * "Find user" searches the server by name or email, and the dropdown offers the matches (up to 50).
 */
export function UserFilter({ value, onChange }: { value: string; onChange: (userId: string) => void }) {
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const qs = new URLSearchParams({ sort: "name", order: "asc", page: "1", pageSize: String(MAX_OPTIONS) });
  if (q) qs.set("q", q);
  const users = useResource<{ items: Option[]; total: number }>(`/api/admin/users?${qs.toString()}`);
  // Keep the chosen user in the list even when the current search doesn't match them.
  const [chosen, setChosen] = useState<Option | null>(null);
  const options = users.data?.items ?? [];
  const shown =
    chosen && value === chosen.id && !options.some((o) => o.id === chosen.id) ? [chosen, ...options] : options;
  const more = (users.data?.total ?? 0) > options.length;

  return (
    <span className="flex flex-wrap items-center gap-2">
      <input
        type="search"
        aria-label="Find user"
        placeholder="Find user"
        maxLength={200}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className="h-9 w-36 rounded-md border border-line bg-surface px-2 text-sm"
      />
      <select
        aria-label="Filter by user"
        value={value}
        onChange={(e) => {
          setChosen(options.find((o) => o.id === e.target.value) ?? null);
          onChange(e.target.value);
        }}
        className="h-9 max-w-64 rounded-md border border-line bg-surface px-2 text-sm"
      >
        <option value="">All users</option>
        {shown.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} ({u.email})
          </option>
        ))}
        {more ? (
          <option value="__more" disabled>
            More users… type in Find user to narrow down
          </option>
        ) : null}
      </select>
    </span>
  );
}
