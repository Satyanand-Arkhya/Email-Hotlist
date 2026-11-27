"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Monitor, Moon, Sun } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { postJson } from "@/lib/api-client";
import { clearPageSize } from "@/lib/page-size";
import { applyTheme, parseTheme, type Theme } from "@/lib/theme";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

const THEME_CHOICES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "auto", label: "Auto", icon: Monitor },
];

/**
 * Avatar (initials) → account menu with name, email, role, Appearance (Light / Dark / Auto) and Log out (PRD §4.1).
 * Closes on outside click / Escape.
 */
export function AccountMenu({
  name,
  email,
  role,
  theme: initialTheme,
}: {
  name: string;
  email: string;
  role: "ADMIN" | "USER";
  theme: Theme;
}) {
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>(initialTheme);

  async function logOut() {
    await postJson("/api/auth/logout");
    clearPageSize(); // the Rows per page choice lasts until log out (PRD §5.5)
    router.replace("/login?reason=signed_out");
    router.refresh();
  }

  return (
    // Non-modal: the page stays visible to screen readers while the menu is open (no hidden-but-focusable controls).
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`${initials(name)}: Account menu for ${name}`} // includes the visible initials (WCAG 2.5.3)
        className="rounded-full p-0.5 hover:shadow-[0_0_0_2px_var(--p-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand aria-expanded:shadow-[0_0_0_2px_var(--p-accent)]"
      >
        <Avatar className="size-8">
          <AvatarFallback className="bg-brand-soft text-[0.8rem] font-semibold text-brand-strong">
            {initials(name)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[280px] rounded-xl border-line p-3 shadow-panel">
        <DropdownMenuLabel className="flex items-center gap-3 p-1 font-normal">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-[0.9rem] font-semibold text-brand-strong"
          >
            {initials(name)}
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[0.88rem] font-semibold text-ink">{name}</span>
            <span className="truncate text-[0.8rem] text-subtle">{email}</span>
          </span>
        </DropdownMenuLabel>
        <div className="mx-1 mt-2 flex items-center justify-between border-t border-line pt-3 text-[0.86rem] text-subtle">
          Signed in as
          <span className="rounded-[5px] bg-sunk px-[7px] py-0.5 text-[0.7rem] font-semibold tracking-[0.06em] uppercase">
            {role === "ADMIN" ? "Admin" : "User"}
          </span>
        </div>
        <div className="mx-1 mt-3 border-t border-line pt-3">
          <span id="appearance-label" className="text-[0.86rem] text-subtle">
            Appearance
          </span>
          <DropdownMenuRadioGroup
            aria-labelledby="appearance-label"
            value={theme}
            onValueChange={(v) => {
              const t = parseTheme(v);
              setTheme(t);
              applyTheme(t);
            }}
            className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-sunk p-[3px]"
          >
            {THEME_CHOICES.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                onSelect={(e) => e.preventDefault()} // keep the menu open while trying the looks
                className="justify-center gap-1.5 rounded-md py-1.5 pr-2 pl-2 text-[0.86rem] font-medium text-subtle data-[state=checked]:bg-surface data-[state=checked]:text-ink data-[state=checked]:shadow-sm [&>span:first-child]:hidden"
              >
                <Icon className="size-3.5" aria-hidden />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </div>
        <DropdownMenuItem
          onSelect={logOut}
          className="mt-2 justify-center rounded-lg border border-line py-2 font-medium hover:border-subtle"
        >
          <LogOut aria-hidden />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
