import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang, type Dict } from "@/lib/i18n";
import { listBuiltinTemplates } from "@/features/templates";
import {
  PERSONAS,
  filterStartersForPersona,
  isPersonaId,
  type PersonaId,
} from "@/lib/shared/persona-front-door";
import HostHeader from "@/components/HostHeader";
import PersonaWorld from "./PersonaWorld";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import TemplateLiveCard from "@/components/templates/TemplateLiveCard";
import TemplateFinder from "@/components/templates/TemplateFinder";
import { siteBase } from "@/lib/shared/site-url";
import { alternatesFor, ogLocale } from "@/lib/shared/seo";
import { SOLUTIONS_CHROME } from "@/lib/shared/solutions";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { sampleHref } from "@/lib/shared/template-sample";
import Reveal from "@/components/design/Reveal";
import EditionRibbon from "@/components/design/EditionRibbon";
import { CORE_PERSONA_IDS } from "@/lib/shared/focus-order";
import { worldJourney } from "@/lib/shared/world-journey";
import { GALLERY_FAMILIES } from "@/lib/shared/reimagine";

export const dynamic = "force-dynamic";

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
    openGraph: {
      type: "website",
      siteName: dict.brand,
      ...ogLocale(lang),
      title: `${dict.galleryTitle} — ${dict.brand}`,
      description: dict.galleryWhat,
      images: [{ url: "/og-seal.png", alt: dict.brand, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${dict.galleryTitle} — ${dict.brand}`,
      description: dict.galleryWhat,
      images: ["/og-seal.png"],
    },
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
 * Choice diet for the deliberate all-gallery (slice D): ten
 * starters were one stacked wall of full-size cards. They now
 * read as three families a visitor recognises — the couple,
 * the family, work & venues — each family a quiet heading and
 * a two-column shelf of miniature invitations wearing their
 * own worlds. Nothing is hidden or deleted (separation, not
 * deletion); the eye chooses a family first, then a card.
 * A persona door keeps its one lead card full-size, the rest
 * of its own world on the shelf below it.
 */
// Reimagined (Shady 2026-12-17 evening): few masterpiece
// invitations first — wedding, engagement, birthday,
// graduation only, no baby on this niche surface (its starter
// keeps working for existing events; it is not sold here) —
// then the organizing shelf (company, conference, reception,
// halls), then quiet traditions collapsed. Christmas is the
// seasonal edition ribbon above, in season only. Family keys
// live in lib/shared/reimagine (one source, behaviour-tested);
// headings are local bilingual copy (dicts at cap).
const FAMILY_COPY = {
  en: {
    masterpieces: "Invitation masterpieces",
    masterpiecesWhat:
      "Few, on purpose — each one a real invitation you make fully yours: your names, your photos, section by section. One link for everyone, or a named invitation for each guest — your choice.",
    organizing: "Organizing — companies, conferences, halls",
    organizingWhat:
      "The full occasion: guests, hall and seating, and the QR you give your ushers to verify guests at the door. Use only what your night needs.",
  },
  ar: {
    masterpieces: "تحف الدعوات",
    masterpiecesWhat:
      "قليلة، عن قصد — كل واحدة دعوة حقيقية تخلّيها بتاعتك بالكامل: أسمائكم، صوركم، قسم قسم. رابط واحد للكل، أو دعوة باسم كل ضيف — اختيارك انت.",
    organizing: "التنظيم — شركات ومؤتمرات وقاعات",
    organizingWhat:
      "المناسبة كاملة: الضيوف، والقاعة والتسكين، ورمز QR اللي بتديه للمنظّمين على الباب عشان يتأكدوا من الضيوف. استخدم اللي ليلتك محتاجاه بس.",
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

  // Declutter: a persona door shows ONLY its own world. The
  // other personas' templates stay one deliberate tap away:
  // the quiet switch at the bottom, or the all-templates
  // gallery (no persona), which shows everything by family.
  const starters = listBuiltinTemplates();
  const ordered = filterStartersForPersona(persona, starters);
  const byKey = new Map(starters.map((t) => [t.id.replace("builtin-", ""), t]));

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
          href="/home#my-halls"
          className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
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
      <HostHeader
        display
        wayfinding
        eyebrow={dict.brand}
        title={active ? dict[active.titleKey] : dict.galleryTitle}
        subline={active ? dict[active.whatKey] : dict.galleryWhat}
      />

      {active && (
        <div className={`ds-band ds-band-${active.id} ds-grain`} aria-hidden="true">
          <PersonaPhoto persona={active.id} priority sizes="(max-width: 768px) 100vw, 768px" />
        </div>
      )}

      {persona === null && <Reveal><EditionRibbon dict={dict} /></Reveal>}

      {persona === null && (
        <nav aria-label={dict.galleryTitle} className="mt-10 flex flex-wrap justify-center gap-2">
          <Link
            href="/templates"
            aria-current="page"
            className="btn-gold inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
            style={{ borderColor: "var(--chrome-line-strong)" }}
          >
            {dict.galleryAllPersonas}
          </Link>
          {CORE_PERSONA_IDS.map((id) => PERSONAS.find((p) => p.id === id)!).map((p) => (
            <Link
              key={p.id}
              href={`/templates?persona=${p.id}`}
              className="chrome-ink-2 inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              {dict[p.titleKey]}
            </Link>
          ))}
        </nav>
      )}

      {/* Check8-C: two taps to one template, for the stranger
          who does not want to judge ten invitations at once.
          All-gallery only — a persona door already knows whose
          night it is, and its world stays pure and undisturbed.
          Browsing below is untouched; the finder only points. */}
      {persona === null && <Reveal><TemplateFinder dict={dict} /></Reveal>}

      {persona !== null && (
        <PersonaWorld persona={persona} dict={dict} lang={lang} />
      )}

      {persona === "halls" && <div className="mt-8">{hallsEntry}</div>}

      {persona === null ? (
        <>
          {GALLERY_FAMILIES.filter((f) => !f.quiet).map((family) => (
            <section key={family.id} data-gallery-family={family.id} aria-label={FAMILY_COPY[lang][family.id as "masterpieces" | "organizing"]} className="mt-14">
              <h2 className="eyebrow eyebrow-gold text-center">{FAMILY_COPY[lang][family.id as "masterpieces" | "organizing"]}</h2>
              <p className="chrome-ink-2 mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed">
                {FAMILY_COPY[lang][`${family.id}What` as "masterpiecesWhat" | "organizingWhat"]}
              </p>
              <div className="gallery-shelf mt-6">
                {family.keys
                  .map((key) => byKey.get(key))
                  .filter((t): t is (typeof starters)[number] => t !== undefined)
                  .map(card)}
                {family.id === "organizing" && hallsEntry}
              </div>
            </section>
          ))}
          <details className="chrome-card mx-auto mt-14 max-w-3xl p-5 sm:p-7">
            <summary className="cursor-pointer list-none text-center [&::-webkit-details-marker]:hidden">
              <span className="chrome-title block text-2xl">{dict.galleryQuietTitle}</span>
              <span className="chrome-ink-2 mx-auto mt-2 block max-w-xl text-sm leading-relaxed">
                {dict.galleryQuietWhat}
              </span>
              <span aria-hidden="true" className="mt-3 block text-lg leading-none">⌄</span>
            </summary>
            {GALLERY_FAMILIES.filter((f) => f.quiet).map((family) => (
              <section key={family.id} data-gallery-family={family.id} aria-label={dict.occasionsCoupleTitle} className="mt-10">
                <h2 className="eyebrow eyebrow-gold text-center">{dict.occasionsCoupleTitle}</h2>
                <div className="gallery-shelf mt-6">
                  {family.keys
                    .map((key) => byKey.get(key))
                    .filter((t): t is (typeof starters)[number] => t !== undefined)
                    .map(card)}
                </div>
              </section>
            ))}
          </details>
        </>
      ) : (
        <>
          {ordered.length > 0 && <div className="mt-4">{card(ordered[0])}</div>}
          {ordered.length > 1 && (
            <details className="chrome-card mt-8 p-5">
              <summary className="cursor-pointer list-none text-center [&::-webkit-details-marker]:hidden">
                <span className="chrome-title block text-xl">{persona === "weddings" ? dict.occasionsCoupleTitle : dict.galleryQuietTitle}</span>
                <span className="chrome-ink-2 mx-auto mt-2 block max-w-md text-sm leading-relaxed">
                  {dict.galleryQuietWhat}
                </span>
                <span aria-hidden="true" className="mt-3 block text-lg leading-none">⌄</span>
              </summary>
              <div className="gallery-shelf mt-6">{ordered.slice(1).map(card)}</div>
            </details>
          )}
        </>
      )}

      {active && (
        <nav
          aria-label={dict.doorSwitchTitle}
          className="hairline-rule mt-14 pt-6 text-sm"
        >
          <p className="chrome-ink-2">{dict.doorSwitchTitle}</p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {PERSONAS.filter((p) => p.id !== active.id).map((p) => (
              <Link key={p.id} href={p.href} className="quiet-link inline-flex min-h-11 items-center font-semibold">
                {dict[p.titleKey]}
              </Link>
            ))}
            <Link href="/templates" className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {dict.doorSeeAllTemplates}
            </Link>
            {/* Agentic3-c: the solution worlds, one quiet tap
                from the switch — never inside a persona world. */}
            <Link href="/solutions" className="quiet-link inline-flex min-h-11 items-center font-semibold">
              {SOLUTIONS_CHROME[lang].solutions}
            </Link>
          </p>
        </nav>
      )}

      {persona === null && (
        <nav
          aria-label={SOLUTIONS_CHROME[lang].solutions}
          className="hairline-rule mt-14 pt-6 text-center text-sm"
        >
          <Link href="/studio" data-studio-door className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {lang === "ar" ? "اعمل دعوتك بنفسك" : "Make your invitation yourself"}
          </Link>
          <Link href="/solutions" className="quiet-link inline-flex min-h-11 items-center font-semibold">
            {SOLUTIONS_CHROME[lang].solutions}
          </Link>
        </nav>
      )}

      {/* Market weirdness (2026-12-17): the gallery is where a
          stranger decides — help and privacy belong here too,
          quiet, as on the landing and solution pages. */}
      <footer className="mt-10 text-center text-sm">
        <nav aria-label={dict.menuMore} className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/help" className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterHelp}</Link>
          <Link href="/privacy" className="quiet-link inline-flex min-h-11 items-center font-semibold">{dict.trustFooterPrivacy}</Link>
        </nav>
      </footer>
    </main>
  );
}
