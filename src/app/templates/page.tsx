import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getDict, LANG_COOKIE, parseLang } from "@/lib/i18n";
import { localizedHref } from "@/lib/shared/public-lang";
import { PERSONAS, isPersonaId, type PersonaId } from "@/lib/shared/persona-front-door";
import { siteBase } from "@/lib/shared/site-url";
import { alternatesFor, publicShareMetadata } from "@/lib/shared/seo";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { worldJourney } from "@/lib/shared/world-journey";
import PublicHeader from "@/components/design/PublicHeader";
import PublicFooter from "@/components/design/PublicFooter";
import TemplateLiveCard from "@/components/templates/TemplateLiveCard";
import {
  catalogueForPersona,
  sampleHrefFor,
} from "@/components/templates/template-catalogue";
import PersonaWorld from "./PersonaWorld";

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  return {
    metadataBase: new URL(siteBase()),
    title: `${dict.galleryTitle} — ${dict.brand}`,
    description: dict.galleryWhat,
    alternates: alternatesFor("/templates", lang),
    ...publicShareMetadata(
      lang, dict.brand, `${dict.galleryTitle} — ${dict.brand}`, dict.galleryWhat,
    ),
  };
}

/**
 * Templates, delete-first: the launch worlds themselves, full
 * sections, each opening the real invitation as a guest. No
 * anchor-nav duplicating the gallery, no clipped pill, no
 * reveal-hidden cards. Persona doors resolve to their own world
 * only; halls is one panel — its library is the organizer's own
 * halls, not a starter card — never band + panel + persona
 * showcase stacked.
 */
const GALLERY_COPY = {
  en: {
    title: "Pick your occasion",
    what: "Open one as a guest first — no account. Start with the world you love, change everything later.",
    organizing: "Organizing a company night, a conference, or a hall?",
    invitations: "Looking for a wedding, engagement, birthday, or graduation invitation?",
  },
  ar: {
    title: "اختاروا مناسبتكم",
    what: "افتحوا واحدة كضيوف الأول — من غير حساب. وابدأوا بالعالم اللي يعجبكم، وغيّروا كل حاجة بعدين.",
    organizing: "بتنظّم ليلة شركة أو مؤتمر أو قاعة؟",
    invitations: "بتدور على دعوة فرح أو خطوبة أو عيد ميلاد أو تخرج؟",
  },
} as const;

export default async function TemplatesGalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ persona?: string }>;
}) {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  const dict = getDict(lang);
  const { persona: rawPersona } = await searchParams;
  const persona: PersonaId | null = isPersonaId(rawPersona) ? rawPersona : null;
  const active = PERSONAS.find((p) => p.id === persona) ?? null;
  const ordered = catalogueForPersona(persona);
  const hallsWorld = occasionWorld("halls")!;

  return (
    <main data-sys="templates" className="core-motion p41-templates">
      <PublicHeader dict={dict} lang={lang} currentPath="/templates" />
      <div className="p41-templates-hero">
        <h1 className="p41-templates-title">
          {active ? dict[active.titleKey] : GALLERY_COPY[lang].title}
        </h1>
        {!active && <p className="p41-templates-what">{GALLERY_COPY[lang].what}</p>}
      </div>

      {persona === "halls" ? (
        <section
          className="world-panel world-panel-halls p41-halls"
          aria-label={dict.personaHallsTitle}
          data-world={hallsWorld.layout}
          style={worldVars(hallsWorld) as CSSProperties}
        >
          <p className="world-panel-what mx-auto mt-2 max-w-md text-center leading-relaxed">
            {dict.galleryHallsWhat}
          </p>
          <p className="mt-5 flex flex-wrap items-center justify-center gap-4">
            <Link href={localizedHref("/home#my-halls", lang)} className="btn-primary">
              {dict.galleryHallsAction}
            </Link>
            <Link
              href={sampleHrefFor("halls", lang)}
              className="world-panel-sample inline-flex min-h-11 items-center text-sm font-semibold"
            >
              {worldJourney("halls", lang).previewLabel}
            </Link>
          </p>
        </section>
      ) : (
        ordered.length > 0 && (
          <section aria-label={dict.galleryTitle} className="p41-gallery">
            {ordered.map((entry, i) => (
              <TemplateLiveCard
                key={entry.key}
                entry={entry}
                dict={dict}
                lang={lang}
                priority={i === 0}
              />
            ))}
          </section>
        )
      )}

      {persona !== null && persona !== "halls" && (
        <div className="p41-persona-world">
          <PersonaWorld persona={persona} dict={dict} lang={lang} />
        </div>
      )}

      <nav aria-label={dict.menuMore} className="p41-cross-door">
        {persona === null || persona === "weddings" ? (
          <Link href={localizedHref("/home", lang)} data-organizing-entrance className="sys-link">
            {GALLERY_COPY[lang].organizing}
          </Link>
        ) : (
          <Link href={localizedHref("/templates", lang)} data-invitations-entrance className="sys-link">
            {GALLERY_COPY[lang].invitations}
          </Link>
        )}
      </nav>

      <div className="p41-foot">
        <PublicFooter dict={dict} lang={lang} currentPath="/templates" />
      </div>
    </main>
  );
}
