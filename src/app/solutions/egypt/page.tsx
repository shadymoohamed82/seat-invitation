import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import PublicHeader from "@/components/design/PublicHeader";
import Reveal from "@/components/design/Reveal";
import { siteBase } from "@/lib/shared/site-url";
import {
  alternatesFor,
  publicShareMetadata,
  serializeJsonLd,
  solutionsIndexStructuredData,
} from "@/lib/shared/seo";
import { SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import {
  EGYPT_OCCASIONS_INDEX,
  EGYPT_OCCASIONS_PATH,
  LOCAL_SOLUTIONS,
  LOCAL_SOLUTION_SLUGS,
} from "@/lib/shared/local-solutions";
import { SolutionBreadcrumb, SolutionFooter } from "../SolutionView";
import {
  catalogueEntry,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import TemplateWorldPreview from "@/components/templates/TemplateWorldPreview";
import { worldJourney } from "@/lib/shared/world-journey";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

/**
 * The quiet index of the Egyptian couple occasions (agentic5-c):
 * engagement, katb kitab and henna, each leading to its own
 * page and world. No gold CTA competes — choosing the night is
 * the one next step, the solutions-index precedent. Breadcrumb
 * leaf is this index; the JSON-LD ItemList mirrors these links.
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = EGYPT_OCCASIONS_INDEX[lang];
  const title = `${copy.metaTitle} — ${dict.brand}`;
  return {
    metadataBase: new URL(siteBase()),
    title,
    description: copy.metaDescription,
    alternates: alternatesFor(EGYPT_OCCASIONS_PATH, lang),
    ...publicShareMetadata(lang, dict.brand, title, copy.metaDescription),
  };
}

export default async function EgyptOccasionsPage() {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const copy = EGYPT_OCCASIONS_INDEX[lang];
  const labels = SOLUTIONS_CHROME[lang];
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = solutionsIndexStructuredData(
    lang,
    copy,
    { home: labels.home, solutions: labels.solutions },
    LOCAL_SOLUTION_SLUGS.map((slug) => ({
      name: LOCAL_SOLUTIONS[slug].copy[lang].eyebrow,
      path: LOCAL_SOLUTIONS[slug].path,
    })),
    EGYPT_OCCASIONS_PATH,
  );
  return (
    <>
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(data),
        }}
      />
      <main className="solutions-screen rise core-motion mx-auto max-w-3xl px-5 pb-20 pt-6 sm:px-8">
        <PublicHeader dict={dict} lang={lang} currentPath="/solutions" />
        <div className="mt-4">
          <SolutionBreadcrumb dict={dict} lang={lang} current={labels.egyptOccasions} />
        </div>
        <header className="relative text-center">
          <p className="eyebrow eyebrow-gold pt-8 sm:pt-12">{labels.egyptOccasions}</p>
          <h1 className="display-promise mx-auto mt-4 max-w-3xl">{copy.title}</h1>
          <p className="lede mx-auto mt-5 max-w-xl">{copy.intro}</p>
        </header>
        <div className="mt-12 space-y-6">
          {LOCAL_SOLUTION_SLUGS.map((slug) => {
            const occasion = LOCAL_SOLUTIONS[slug].copy[lang];
            return (
              <Reveal key={slug}>
                <article className="solution-world-card chrome-card p-5 sm:p-7">
                  {/* Coherence36: each Egyptian occasion shows its
                      own invitation, not a text-only card. */}
                  <div className="mx-auto mb-5 max-w-sm">
                    <TemplateWorldPreview
                      entry={catalogueEntry(LOCAL_SOLUTIONS[slug].sample)!}
                      dict={dict}
                      lang={lang}
                      variant="compact"
                    />
                  </div>
                  <p className="eyebrow eyebrow-gold">{occasion.eyebrow}</p>
                  <h2 className="chrome-title mt-2 text-2xl">{occasion.title}</h2>
                  {/* Rebuild38: meta description is search copy,
                      not card copy — the world's one line instead. */}
                  <p className="chrome-ink-2 mt-2 leading-relaxed">
                    {worldJourney(LOCAL_SOLUTIONS[slug].sample, lang).who}
                  </p>
                  <Link
                    href={LOCAL_SOLUTIONS[slug].path}
                    className="solution-world-open quiet-link mt-3 inline-flex min-h-11 items-center text-sm font-semibold"
                  >
                    {lang === "ar" ? `افتح ${occasion.eyebrow}` : `Open ${occasion.eyebrow}`}{" "}
                    <span aria-hidden="true" className="inline-block rtl:-scale-x-100">›</span>
                  </Link>
                  <Link
                    href={sampleHrefFor(LOCAL_SOLUTIONS[slug].sample, lang)}
                    className="quiet-link ms-5 inline-flex min-h-11 items-center text-sm font-semibold"
                  >
                    {worldJourney(LOCAL_SOLUTIONS[slug].sample, lang).previewLabel}
                  </Link>
                </article>
              </Reveal>
            );
          })}
        </div>
        <SolutionFooter dict={dict} lang={lang} current="egypt" />
      </main>
    </>
  );
}
