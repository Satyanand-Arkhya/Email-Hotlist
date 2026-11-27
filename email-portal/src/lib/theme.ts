/**
 * Light / Dark / Auto (PRD §4.1). Each browser keeps its own choice in a plain cookie (not secret, not used for
 * anything else), so the server can render the page in the right colours from the first paint — no flash and no
 * inline script (the Content-Security-Policy stays strict). Auto follows the device setting, like the prototype.
 */
export const THEMES = ["light", "dark", "auto"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "ep_theme";
const ONE_YEAR = 365 * 24 * 60 * 60;

/** Anything other than an exact known value (missing, tampered, too long…) counts as Auto. */
export function parseTheme(value: string | undefined | null): Theme {
  return (THEMES as readonly string[]).includes(value ?? "") ? (value as Theme) : "auto";
}

/** The value for <html data-theme>: none for Auto, so the device setting decides. */
export function themeAttribute(theme: Theme): "light" | "dark" | undefined {
  return theme === "auto" ? undefined : theme;
}

/** Browser only: remember the choice and apply it at once. */
export function applyTheme(theme: Theme): void {
  const t = parseTheme(theme);
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE}=${t}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Strict${secure}`;
  const attr = themeAttribute(t);
  if (attr) document.documentElement.dataset.theme = attr;
  else delete document.documentElement.dataset.theme;
}
