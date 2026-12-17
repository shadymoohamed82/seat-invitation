import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { PlatformMap } from "@/components/trust/PlatformMap";
import { alternatesFor, ogLocale } from "@/lib/shared/seo";
import Link from "next/link";
import { breadcrumbForPath } from "@/lib/platform-map";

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
    <TrustShell dict={dict} title={dict.trustHelpTitle} what={dict.trustHelpWhat} currentPath="/help">
      {/* Platform map first (2026-12-17): a lost visitor's first
          question is "where do I start?", not refunds. The map is
          the canonical one in src/lib/platform-map.ts. */}
      {/* UX-A: where am I — the map's breadcrumb, rendered at last
          (it existed in platform-map.ts but no page showed it).
          Current page marked, never a link to itself. */}
      <nav data-where-am-i aria-label={dict.trustFooterHelp} className="text-sm">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {breadcrumbForPath("/help").map((crumb) => (
            <li key={crumb.labelEn} className="flex items-center gap-2">
              {crumb.href && !crumb.current ? (
                <Link href={crumb.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                  {lang === "ar" ? crumb.labelAr : crumb.labelEn}
                </Link>
              ) : (
                <span aria-current="page" className="chrome-ink-2 inline-flex min-h-11 items-center">
                  {lang === "ar" ? crumb.labelAr : crumb.labelEn}
                </span>
              )}
              {!crumb.current && <span aria-hidden="true" className="chrome-ink-2">→</span>}
            </li>
          ))}
        </ol>
      </nav>
      {/* UX-A: the map IS the start/guest answer (one primary start
          per door); the old start + guest sections below it said
          the same thing a second time, so they are gone. What
          stays is what the map cannot say: cost principle,
          password, refunds, developers. */}
      <PlatformMap lang={lang} currentPath="/help" />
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
        title={dict.trustHelpPasswordTitle}
        what={dict.trustHelpPasswordWhat}
        action={{ href: "/home#signin", label: dict.trustHelpPasswordAction }}
      />
      <TrustSection id="refunds" title={dict.trustRefundTitle} what={dict.trustRefundWhat} />
      <TrustSection title={dict.trustHelpApiTitle} what={dict.trustHelpApiWhat} action={{ href: "/docs", label: dict.trustHelpApiAction }} />
    </TrustShell>
  );
}
