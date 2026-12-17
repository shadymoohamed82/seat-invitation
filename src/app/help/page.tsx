import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { PlatformMap } from "@/components/trust/PlatformMap";
import { alternatesFor, ogLocale } from "@/lib/shared/seo";
import Link from "next/link";
import { breadcrumbForPath } from "@/lib/platform-map";

export const dynamic = "force-dynamic";

/** Plain getting-started checklist (local bilingual copy, platform-map
 * pattern): the three steps a new organiser actually takes, each one
 * tap from here. Nothing is forced — hall, seating and entry codes
 * stay choices made inside the occasion. */
const CHECKLIST = {
  en: {
    title: "Getting started, step by step",
    steps: [
      { href: "/templates", label: "Choose an invitation design" },
      { href: "/events/new", label: "Create your occasion and make it yours" },
      { href: "/home", label: "Share the invitation link and watch the replies" },
    ],
  },
  ar: {
    title: "البداية، خطوة بخطوة",
    steps: [
      { href: "/templates", label: "اختر تصميم الدعوة" },
      { href: "/events/new", label: "أنشئ مناسبتك واجعلها لك" },
      { href: "/home", label: "شارك رابط الدعوة وتابع الردود" },
    ],
  },
} as const;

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
    <TrustShell dict={dict} title={dict.trustHelpTitle} what={dict.trustHelpWhat} currentPath="/help" lang={lang}>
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
      <section id="getting-started-checklist" className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
        <h2 className="chrome-title text-2xl">{CHECKLIST[lang].title}</h2>
        <ol className="mt-4 space-y-2">
          {CHECKLIST[lang].steps.map((step, i) => (
            <li key={step.href}>
              <Link href={step.href} className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 hover:underline">
                <span aria-hidden="true" className="eyebrow eyebrow-gold">{i + 1}</span>
                <span className="text-sm font-semibold">{step.label}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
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
