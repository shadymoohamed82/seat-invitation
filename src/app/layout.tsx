import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { dirOf, getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AiAssistant } from "@/features/ai-assistant";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { siteBase } from "@/lib/shared/site-url";
import { ogLocale, structuredData } from "@/lib/shared/seo";
import "./tokens.css";
import "./globals.css";
import "./night-unfolds.css";
import "./design-system.css";
import "./identity.css";
import "./frame-unify.css";
import "./screens-depth.css";
import "./shape-system.css";

// The browser tab is UI copy too: its title and description follow the
// active language (v1.3.1), from the same dictionary as the screens.
export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Check8-C: every platform link a host forwards — landing,
  // help, a persona door — now previews in chat with the seal
  // and the tagline, the same first impression the invitation
  // itself already makes. Pages with their own preview (the
  // invitation, the gallery) override it; nothing here names
  // a guest, a price or a lock.
  return {
    metadataBase: new URL(siteBase()),
    title: `${dict.brand} — ${dict.tagline}`,
    description: dict.metaDescription,
    icons: { icon: "/favicon.svg" },
    openGraph: {
      type: "website",
      siteName: dict.brand,
      ...ogLocale(lang),
      title: `${dict.brand} — ${dict.tagline}`,
      description: dict.metaDescription,
      images: [{ url: "/og-seal.png", alt: dict.brand, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${dict.brand} — ${dict.tagline}`,
      description: dict.metaDescription,
      images: ["/og-seal.png"],
    },
  };
}

// Browser chrome joins the identity: ivory paper in light, the
// evergreen night in dark (Arch-in-the-Night tokens, identity.css).
// viewportFit cover lets the door/invitation use the full phone
// screen; safe-area padding is already handled per surface.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf6ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0d231a" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // CSP nonce minted per request in middleware; the theme script
  // is the one inline script we own, so it carries the nonce and
  // script-src needs no 'unsafe-inline'.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // suppressHydrationWarning: the theme script (next-themes) may add
    // the `dark` class to <html> before React hydrates; that mismatch
    // is expected, not an error.
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <body>
        {/* Truthful structured data (agentic-c): WebSite +
            Organization + WebApplication, no price/rating —
            see src/lib/shared/seo.ts. Data block, not code. */}
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              structuredData(lang, dict, getDict(lang === "ar" ? "en" : "ar").brand),
            ),
          }}
        />
        {/* Keyboard/screen-reader bypass (WCAG 2.4.1): first tab
            stop on every page, visible only on focus. Pages keep
            their own <main> landmark; the wrapper is the jump
            target so no page needs an id edit. */}
        <a className="skip-link" href="#main-content">
          {dict.skipToContent}
        </a>
        <ThemeProvider nonce={nonce}>
          {/* Perf slice: no initialDict - the dict is a cacheable
              chunk (loadDict), not 210 KB of every page's RSC. */}
          <LanguageProvider initialLang={lang}>
            <AiAssistant>
              <div id="main-content" tabIndex={-1}>
                {children}
              </div>
            </AiAssistant>
          </LanguageProvider>
        </ThemeProvider>
        <SiteAnalytics />
      </body>
    </html>
  );
}
