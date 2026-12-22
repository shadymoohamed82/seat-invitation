import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, type Dict } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { listBuiltinTemplates } from "@/features/templates";
import {
  PERSONAS,
  isPersonaId,
  type PersonaId,
} from "@/lib/shared/persona-front-door";
import ArchMark from "@/components/design/ArchMark";
import { LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle } from "@/components/ui";
import PersonaWorld from "./PersonaWorld";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import TemplateLiveCard from "@/components/templates/TemplateLiveCard";
import { siteBase } from "@/lib/shared/site-url";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { sampleHref } from "@/lib/shared/template-sample";
import Reveal from "@/components/design/Reveal";
import { worldJourney } from "@/lib/shared/world-journey";
import { galleryKeysForPersona } from "@/lib/shared/reimagine";

// Transform5: no force-dynamic — this page stays dynamic via
// the language cookie + per-request CSP nonce (root layout),
// honestly, but the directive also disabled the Data Cache
// and blocked any future static split. See
// docs/adr-public-pages-static-csp.md.

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  // Check8-C: the gallery is the link a host forwards to a
  // friend ("pick one for our night") — its chat preview now
  // carries the seal and the gallery's own promise instead of
  // bare text. Persona doors keep the same honest preview.
  return {
    metadataBase: new URL(siteBase()),
    title: `${dict.galleryTitle} — ${dict.brand}`,
    description: dict.galleryWhat,
    // Persona doors (?persona=) canonicalise to the one gallery;
    // hreflang alternates are the plain EN/AR gallery urls.
    alternates: alternatesFor("/templates", lang),
    ...publicShareMetadata(
      lang, dict.brand, `${dict.galleryTitle} — ${dict.brand}`, dict.galleryWhat,
    ),
  };
}

const STARTER_NAME_KEYS: Record<string, keyof Dict> = {
  "annual-dinner": "starterAnnualDinnerName",
  wedding: "starterWeddingName",
  engagement: "starterEngagementName",
  "katb-kitab": "starterKatbKitabName",
  henna: "starterHennaName",
  birthday: "starterBirthdayName",
  graduation: "starterGraduationName",
  "baby-shower": "starterBabyShowerName",
  "standing-reception": "starterStandingReceptionName",
  conference: "starterConferenceName",
};

/**
 * Shape S3 gallery choice diet (2026-12-18): the public gallery
 * is the launch-4 invitation worlds only — wedding, engagement,
 * birthday, graduation — each one working sample, one direction
 * first view. Professional starters live behind the Organizing
 * entrance / Create picker; quiet traditions stay starters in
 * Create, not sold here. Legacy ?persona= doors resolve to
 * their own world only (galleryKeysForPersona, one source), so
 * a couple never meets a conference/company surface and the
 * reverse — persona soup impossible by construction, no chips,
 * no finder, no cross-persona switch wall. Local bilingual
 * copy (dicts at cap).
 */
const GALLERY_COPY = {
  en: {
    organizing: "Organizing a company night, a conference, or a hall?",
    invitations: "Looking for a wedding, engagement, birthday, or graduation invitation?",
  },
  ar: {
    organizing: "بتنظّم ليلة شركة أو مؤتمر أو قاعة؟",
    invitations: "بتدور على دعوة فرح أو خطوبة أو عيد ميلاد أو تخرج؟",
  },
} as const;

/**
 * Template gallery per persona: the starters, visible BEFORE
 * sign-in — a visitor from a persona door sees their kind of
 * night first, then starts through the existing creation flow
 * with the template pre-loaded (?template=). Nothing here
 * creates anything and nothing is forced: every starter stays
 * changeable in the form. Hall owners get the my-halls entry
 * in their own world instead of a starter card — their library
 * is their own halls, not a preset.
 */
export default async function TemplatesGalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string }>;
}) {
  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const { persona: rawPersona } = await searchParams;
  const persona: PersonaId | null = isPersonaId(rawPersona) ? rawPersona : null;
  const active = PERSONAS.find((p) => p.id === persona) ?? null;

  const starters = listBuiltinTemplates();
  const byKey = new Map(starters.map((t) => [t.id.replace("builtin-", ""), t]));
  const ordered = galleryKeysForPersona(persona)
    .map((key) => byKey.get(key))
    .filter((t): t is (typeof starters)[number] => t !== undefined);

  const card = (starter: (typeof starters)[number], i = 0) => {
    const key = starter.id.replace("builtin-", "");
    const nameKey = STARTER_NAME_KEYS[key];
    return (
      <Reveal key={starter.id} delay={Math.min(i, 5) * 70}>
      <TemplateLiveCard
        starterId={starter.id}
        starterName={nameKey ? dict[nameKey] : starter.name}
        snapshot={starter.snapshot}
        dict={dict}
        lang={lang}
        priority={i === 0}
      />
      </Reveal>
    );
  };

  const hallsWorld = occasionWorld("halls")!;
  const hallsEntry = (
    <Reveal className="h-full"><section
      className="world-panel world-panel-halls"
      aria-label={dict.personaHallsTitle}
      data-world={hallsWorld.layout}
      style={worldVars(hallsWorld) as CSSProperties}
    >
      <p className="world-panel-motif" aria-hidden="true">
        <WorldMotif layout={hallsWorld.layout} className="mx-auto h-8 w-28" />
      </p>
      {persona === null && (
        <h3 className="mt-3 text-center font-serif text-2xl font-semibold">
          {dict.personaHallsTitle}
        </h3>
      )}
      <p className="world-panel-what mx-auto mt-2 max-w-md text-center leading-relaxed">
        {dict.galleryHallsWhat}
      </p>
      <p className="world-panel-what mx-auto mt-2 max-w-md text-center text-sm leading-relaxed">
        {worldJourney("halls", lang).shortJourney}
      </p>
      <p className="mt-5 flex flex-wrap items-center justify-center gap-4">
        <Link
          href={localizedHref("/home#my-halls", lang)}
          className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold"
        >
          {dict.galleryHallsAction}
        </Link>
        <Link href={sampleHref("halls")} className="world-panel-sample inline-flex min-h-11 items-center text-sm font-semibold">
          {worldJourney("halls", lang).previewLabel}
        </Link>
      </p>
    </section></Reveal>
  );

  return (
    <main className={`rise core-motion mx-auto px-5 pb-20 pt-6 ${persona === null ? "max-w-5xl" : "max-w-3xl"}`}>
      {/* Public header: brand home + sign-in + toggles. The
          signed-in spine read as an app bottom-nav here and
          confused strangers (390px audit 2026-12-22). */}
      <header data-public-header className="flex items-center justify-between gap-3">
        <Link href={localizedHref("/", lang)} className="flex min-h-11 min-w-0 items-center gap-2 font-bold">
          <ArchMark className="h-7 w-7 shrink-0" />
          <span className="truncate">{dict.brand}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link href={localizedHref("/home", lang)} className="inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-bold" style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}>
            {dict.landingHostSignIn}
          </Link>
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>
      <div className="pt-10 text-center sm:pt-14">
        <h1 className="display-promise mx-auto max-w-3xl">{active ? dict[active.titleKey] : dict.galleryTitle}</h1>
        {!active && <p className="lede mx-auto mt-5 max-w-xl">{dict.galleryWhat}</p>}
      </div>

      {active && active.id === "halls" && (
        /* Band box: globals.css .ds-band already fixes
           height: 10rem — no inline duplicate to drift. */
        <div className={`ds-band ds-band-${active.id} ds-grain`} aria-hidden="true">
          <PersonaPhoto persona={active.id} priority sizes="(max-width: 768px) 100vw, 768px" />
        </div>
      )}

      {persona === "halls" && <div className="mt-6">{hallsEntry}</div>}

      {persona === null ? (
        /* Crowding diet: the masthead already says what this is;
           a second heading+lede pushed the first invitation
           below the fold. Cards are the distinct element. */
        <section aria-label={dict.galleryTitle} className="mt-8">
          <div className="gallery-shelf">{ordered.map(card)}</div>
        </section>
      ) : (
        ordered.length > 0 && (
          <div className="gallery-shelf mt-6">{ordered.map(card)}</div>
        )
      )}

      {/* Declutter r4: previews carry the choice — invitation
          cards (names/emotion) lead the persona world; who +
          ritual + journey follow as summary-then-detail. */}
      {persona !== null && (
        <div className="mt-10">
          <PersonaWorld persona={persona} dict={dict} lang={lang} />
        </div>
      )}

      <nav aria-label={dict.menuMore} className="hairline-rule mt-14 pt-6 text-center text-sm">
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href={localizedHref("/studio", lang)} data-studio-door className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {lang === "ar" ? "اعمل دعوتك بنفسك" : "Make your invitation yourself"}
          </Link>
          {persona === null || persona === "weddings" ? (
            <Link href={localizedHref("/home", lang)} data-organizing-entrance className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {GALLERY_COPY[lang].organizing}
            </Link>
          ) : (
            <Link href={localizedHref("/templates", lang)} data-invitations-entrance className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {GALLERY_COPY[lang].invitations}
            </Link>
          )}
          <Link href={localizedHref("/help", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterHelp}</Link>
          <Link href={localizedHref("/privacy", lang)} className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterPrivacy}</Link>
        </p>
      </nav>
    </main>
  );
}
