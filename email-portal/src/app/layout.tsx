import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme, themeAttribute } from "@/lib/theme";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

// The prototype's typefaces; next/font serves them from this site (no outside requests, CSP stays strict).
const plexSans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Arkhya Tech Email Portal",
  description: "Send one email to one, several or all of your mailing lists.",
  robots: { index: false, follow: false },
};

/** Every page renders per request (never pre-built), so each response carries its own CSP nonce. */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  // Light / Dark from the account menu; no attribute = Auto (follows the device).
  const theme = themeAttribute(parseTheme((await cookies()).get(THEME_COOKIE)?.value));
  return (
    <html lang="en" data-theme={theme} className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
