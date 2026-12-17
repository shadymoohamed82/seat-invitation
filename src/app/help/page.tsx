import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { PlatformMap } from "@/components/trust/PlatformMap";
import { alternatesFor, ogLocale } from "@/lib/shared/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${dict.trustFooterHelp} — ${dict.brand}`,
    description: dict.metaDescription,
    alternates: alternatesFor("/help", lang),
    openGraph: { type: "website", siteName: dict.brand, ...ogLocale(lang) },
  };
}

/**
 * Help + refund principle (Slice B, check2). The refund section
 * states a principle only — no price, no invented terms: exact
 * prices/terms belong to the pricing decision and are shown
 * before payment when that day comes.
 */
export default async function HelpPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return (
    <TrustShell dict={dict} title={dict.trustHelpTitle} what={dict.trustHelpWhat}>
      {/* Platform map first (2026-12-17): a lost visitor's first
          question is "where do I start?", not refunds. The map is
          the canonical one in src/lib/platform-map.ts. */}
      <PlatformMap lang={lang} />
      <TrustSection
        title={dict.trustHelpStartTitle}
        what={dict.trustHelpStartWhat}
        action={{ href: "/templates", label: dict.trustHelpStartAction }}
      />
      {/* Market weirdness (2026-12-17): the buyer's first
          question — what does starting cost — had no answer on
          this page; the refund principle below implied paid
          events out of nowhere. Existing words only: preparing
          costs nothing, and exact prices/terms are shown before
          any payment (the refund section). No price is promised
          here while the pricing model is undecided. */}
      <TrustSection
        title={dict.pricePreviewTitle}
        what={dict.journeyStepStartWhat}
        action={{ href: "#refunds", label: dict.trustRefundTitle }}
      />
      <TrustSection
        title={dict.trustHelpGuestTitle}
        what={dict.trustHelpGuestWhat}
        action={{ href: "/invite/recover", label: dict.trustHelpGuestAction }}
      />
      <TrustSection
        title={dict.trustHelpPasswordTitle}
        what={dict.trustHelpPasswordWhat}
        action={{ href: "/home#signin", label: dict.trustHelpPasswordAction }}
      />
      <TrustSection id="refunds" title={dict.trustRefundTitle} what={dict.trustRefundWhat} />
      <TrustSection title={dict.trustHelpApiTitle} what={dict.trustHelpApiWhat} action={{ href: "/docs", label: dict.trustHelpApiAction }} />
    </TrustShell>
  );
}
