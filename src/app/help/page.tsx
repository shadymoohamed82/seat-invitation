import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { TrustSection, TrustShell } from "@/components/trust/TrustChrome";
import { RefundTerms } from "@/components/trust/RefundTerms";
import { PlatformMap } from "@/components/trust/PlatformMap";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import Link from "next/link";
import { HELP_JOURNEYS_COPY, helpJourneys } from "@/lib/help-journeys";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    title: `${dict.trustFooterHelp} — ${dict.brand}`,
    description: dict.metaDescription,
    alternates: alternatesFor("/help", lang),
    ...publicShareMetadata(lang, dict.brand, `${dict.trustFooterHelp} — ${dict.brand}`, dict.metaDescription),
  };
}

/**
 * Help (Slice B). Pricing shape approved 2026-12-21 (EGP
 * founding amounts, manual-first payment — see /pricing) and
 * refund terms approved 2026-12-22, rendered from the same
 * shared RefundTerms/dictionary as /pricing. Lock off, no
 * payment taken yet — the terms say so plainly.
 */
export default async function HelpPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const apiAction = { href: "/docs", label: dict.trustHelpApiAction };
  return (
    <TrustShell dict={dict} title={dict.trustHelpTitle} what={dict.trustHelpWhat} currentPath="/help" lang={lang}>
      {/* Platform map first (2026-12-17): a lost visitor's first
          question is "where do I start?". The map is
          the canonical one in src/lib/platform-map.ts. */}
      {/* UX-A: where am I — the map's breadcrumb, rendered at last
          (it existed in platform-map.ts but no page showed it).
          Current page marked, never a link to itself. */}
      {/* Crowding diet: the shell title is the where-am-I; the
          breadcrumb repeated it and the map's first card. */}
      {/* UX-A: the map IS the start/guest answer (one primary start
          per door); the old start + guest sections below it said
          the same thing a second time, so they are gone. What
          stays is what the map cannot say: cost principle,
          password, developers. */}
      <PlatformMap lang={lang} currentPath="/help" />
      {/* Shape S10: help as "I want to…" journeys — each a few
          steps in the person's words, ending with one clear step
          onto the real screen. Native details: one path open at
          a time by hand, no tour, no lecture (plan §5.6). */}
      {/* Declutter r2: step numerals are wayfinding, not accent;
          gold on this page means "start here" only (~10%). */}
      <section id="journeys" className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
        <h2 className="chrome-title text-2xl">{HELP_JOURNEYS_COPY[lang].title}</h2>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">
          {HELP_JOURNEYS_COPY[lang].what}
        </p>
        <div className="mt-4 space-y-2">
          {helpJourneys(lang).map((journey) => (
            <details key={journey.id} data-help-journey={journey.id} className="rounded-2xl border border-[var(--gold-hairline)] px-4 py-1">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
                {journey.title}
              </summary>
              <ol className="space-y-2 pb-2 pt-1">
                {journey.steps.map((step, i) => (
                  <li key={step.label} className="flex items-start gap-3 text-sm">
                    <span aria-hidden="true" className="eyebrow">{i + 1}</span>
                    <span>{step.label}</span>
                  </li>
                ))}
              </ol>
              <Link
                href={journey.href}
                className="chrome-btn-secondary mb-3 inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-semibold"
              >
                {journey.action}
              </Link>
            </details>
          ))}
        </div>
      </section>
      {/* What starting costs, honestly: free to build/preview,
          founding amounts on /pricing, confirmed before
          manual payment — then the approved refund terms,
          same words as /pricing. */}
      <TrustSection
        title={dict.pricePreviewTitle}
        what={dict.journeyStepStartWhat}
        action={{ href: localizedHref("/pricing", lang), label: lang === "ar" ? "شوف الأسعار" : "See pricing" }}
      />
      <RefundTerms dict={dict} />
      {/* Declutter r3: password/API are rare detail — summary-
          then-detail. */}
      <details data-help-password-details className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
        <summary className="flex min-h-11 cursor-pointer items-center">
          <span className="chrome-title text-2xl">{dict.trustHelpPasswordTitle}</span>
        </summary>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{dict.trustHelpPasswordWhat}</p>
        <Link href={localizedHref("/home#signin", lang)} className="trust-action mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline">
          {dict.trustHelpPasswordAction}
        </Link>
      </details>
      <details data-help-api-details className="trust-section chrome-card scroll-mt-8 p-5 sm:p-6">
        <summary className="flex min-h-11 cursor-pointer items-center">
          <span className="chrome-title text-2xl">{dict.trustHelpApiTitle}</span>
        </summary>
        <p className="chrome-ink-2 mt-2 max-w-xl text-sm leading-relaxed">{dict.trustHelpApiWhat}</p>
        <Link href={apiAction.href} className="trust-action mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline">
          {apiAction.label}
        </Link>
      </details>
    </TrustShell>
  );
}
