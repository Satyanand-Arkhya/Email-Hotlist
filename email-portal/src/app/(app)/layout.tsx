import Image from "next/image";
import { AccountMenu } from "@/components/shell/account-menu";
import { SideNav } from "@/components/shell/side-nav";
import { requireUser } from "@/server/auth/current-user";
import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

/**
 * Signed-in layout shared by Admin and User (PRD §4.1): white top bar with logo, product name and avatar;
 * side menu below. Top bar and menu stay in place; only the page content scrolls.
 * Columns use minmax(0, …) so wide content (such as the menu row on phones) scrolls inside itself instead of
 * widening the whole page.
 * Every page below also checks the session and role itself (requireUser) — this layout is not the only guard.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr] bg-page text-ink md:grid-cols-[232px_minmax(0,1fr)] md:grid-rows-[auto_1fr]">
      <header className="flex min-h-14 items-center justify-between gap-4 border-b border-line bg-white px-4 md:col-span-2 md:px-5">
        <div className="flex min-w-0 items-center gap-3 text-[var(--brand-navy)]">
          <Image
            src="/arkhya-logo.png"
            alt="Arkhya Tech"
            width={108}
            height={42}
            priority
            className="h-[34px] w-auto md:h-[42px]"
          />
          <span className="truncate border-l border-line pl-3 text-sm font-semibold md:text-base">
            Arkhya Tech Email Portal
          </span>
        </div>
        <AccountMenu name={user.name} email={user.email} role={user.role} theme={theme} />
      </header>
      <SideNav role={user.role} />
      <main id="content" className="min-h-0 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
