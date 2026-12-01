import type { Metadata } from "next";
import { cookies } from "next/headers";
import { dirOf, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seat Invitation — Every guest. Every seat. One live map.",
  description:
    "A cinematic invitation where each guest picks their seat in seconds, and the host watches the hall fill live.",
  icons: { icon: "/favicon.svg" },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  return (
    // suppressHydrationWarning: the theme script (next-themes) may add
    // the `dark` class to <html> before React hydrates; that mismatch
    // is expected, not an error.
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <LanguageProvider initialLang={lang}>{children}</LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
