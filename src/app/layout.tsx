import type { Metadata } from "next";
import { cookies } from "next/headers";
import { dirOf, getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AiAssistant } from "@/features/ai-assistant";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import "./globals.css";
import "./night-unfolds.css";
import "./design-system.css";
import "./identity.css";

// The browser tab is UI copy too: its title and description follow the
// active language (v1.3.1), from the same dictionary as the screens.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${dict.brand} — ${dict.tagline}`,
    description: dict.metaDescription,
    icons: { icon: "/favicon.svg" },
  };
}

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
          <LanguageProvider initialLang={lang} initialDict={getDict(lang)}>
            <AiAssistant>{children}</AiAssistant>
          </LanguageProvider>
        </ThemeProvider>
        <SiteAnalytics />
      </body>
    </html>
  );
}
