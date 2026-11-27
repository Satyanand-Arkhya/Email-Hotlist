"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, List, Mail, PenLine, Users } from "lucide-react";
import { cn } from "@/lib/utils";

/** Side menu items in groups, as in the prototype (PRD §4.1). Only these are pages; everything else is a popup. */
const MENUS = {
  ADMIN: [
    { section: "Overview", items: [{ href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
    { section: "People", items: [{ href: "/admin/users", label: "Users", icon: Users }] },
    {
      section: "What users do",
      items: [
        { href: "/admin/mailing-lists", label: "Mailing lists", icon: List },
        { href: "/admin/status", label: "Status", icon: Mail },
      ],
    },
  ],
  USER: [
    { section: "Lists", items: [{ href: "/lists", label: "My mailing lists", icon: List }] },
    {
      section: "Email",
      items: [
        { href: "/posting", label: "Posting", icon: PenLine },
        { href: "/status", label: "Status", icon: Mail },
      ],
    },
  ],
} as const;

/** Side menu on wide screens; a row of items under the top bar on narrow screens. Never scrolls with the page. */
export function SideNav({ role }: { role: "ADMIN" | "USER" }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="min-w-0 border-b border-line bg-surface px-3 py-1.5 md:border-r md:border-b-0 md:px-3 md:py-3.5"
    >
      <ul className="flex flex-row gap-x-1 gap-y-0.5 overflow-x-auto md:flex-col md:overflow-visible">
        {MENUS[role].map((group) => (
          <li key={group.section} className="contents md:block">
            <span
              aria-hidden
              className="hidden px-2.5 pt-2.5 pb-1 text-[0.68rem] font-semibold tracking-[0.08em] text-subtle uppercase md:block"
            >
              {group.section}
            </span>
            <ul className="contents md:flex md:flex-col md:gap-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = path === href || path.startsWith(href + "/");
                return (
                  <li key={href} className="shrink-0">
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 font-medium whitespace-nowrap text-subtle hover:bg-sunk hover:text-ink md:py-2",
                        active && "bg-brand-soft text-ink hover:bg-brand-soft [&_svg]:text-brand",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
