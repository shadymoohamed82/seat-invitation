import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import type { StarterFacts } from "@/lib/shared/persona-front-door";
import { sampleForKey, sampleHref, type SampleKey } from "@/lib/shared/template-sample";
import { occasionWorld, worldDateLabel, worldVars } from "@/lib/shared/occasion-worlds";
import { localizedHref } from "@/lib/shared/public-lang";
import type { CSSProperties } from "react";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WorldMotif from "./WorldMotif";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import { worldJourney } from "@/lib/shared/world-journey";

/**
 * TemplateLiveCard — every starter opens on its OWN world:
 * miniature composition, motif, typography voice and 60-30-10
 * palette from occasion-worlds, with human occasion language
 * beside it. Internal capability badges never reach this
 * guest-facing card — the starter's real defaults stay
 * host-side truth (creation form), the card speaks like the
 * occasion itself.
 * Slice D: the miniature reads as the invitation itself —
 * eyebrow, names, date AND venue in the world's voice (the
 * dress-code note left the card: choice diet, it belongs
 * inside the sample). The photo carries its own fallback art
 * (Atmosphere per world), so a failed photo never leaves a
 * hole or another occasion's room.
 * Leap slice B: preview = the real invitation, and it is the
 * one gold next step — a world-ground bar at the miniature's
 * foot names the ritual, the body carries the edit/share
 * journey in one line, and starting a template steps back to
 * the quiet link. Nobody is asked to create before they have
 * opened the invitation their guests will open.
 */
/**
 * One emotional line per launch world (design transformation
 * 2026-12-22): the repeated "open one link… reply in seconds"
 * skeleton died here — each world speaks in its own register,
 * recognisable before the shape is even read. Local copy, one
 * language rendered (purity by construction).
 */
const WORLD_LINE: Record<string, { en: string; ar: string }> = {
  wedding: {
    en: "The seal, your names, the night itself.",
    ar: "الختم، وأسمائكم، والليلة نفسها.",
  },
  engagement: {
    en: "The first yes, told gently.",
    ar: "أول أيوه، بتتقال على مهلها.",
  },
  birthday: {
    en: "A poster for the one you love.",
    ar: "بوستر للي بتحبه، بصوت عالي وفرحة.",
  },
  graduation: {
    en: "The proud news, set like a certificate.",
    ar: "الخبر الحلو، مكتوب زي الشهادة.",
  },
};

const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings",
  "annual-dinner": "companies",
  "standing-reception": "halls",
  conference: "conferences",
  engagement: "engagement", "katb-kitab": "katb-kitab", henna: "henna",
  birthday: "birthday", graduation: "graduation", "baby-shower": "baby-shower",
};

export default function TemplateLiveCard({
  starterId,
  starterName,
  dict,
  lang,
  priority = false,
}: {
  starterId: string;
  starterName: string;
  snapshot: StarterFacts;
  dict: Dict;
  lang: Lang;
  /** First card only: its photo is the gallery LCP candidate. */
  priority?: boolean;
}) {
  const key = starterId.replace("builtin-", "");
  const sample = sampleForKey(key);
  const world = occasionWorld(key);
  const journey = sample ? worldJourney(sample.key, lang) : null;
  const worldLine = WORLD_LINE[key]?.[lang];
  const startHref = ["wedding", "engagement", "birthday", "graduation"].includes(key)
    ? localizedHref(`/studio?occasion=${encodeURIComponent(key)}`, lang)
    : localizedHref(`/events/new?template=${encodeURIComponent(starterId)}`, lang);
  return (
    <article className="template-live" data-template-live={key} data-world={world?.layout}>
      {/* Heading + the world's one line lead; the miniature is
          the proof under them, never text after the card. */}
      <div className="template-live-body">
        <h2 className="door-name">{starterName}</h2>
        {worldLine && (
          <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{worldLine}</p>
        )}
      </div>
      {/* Action one of two: the miniature itself opens the real
          invitation as a guest. */}
      <Link
        href={sampleHref(key as SampleKey)}
        data-world-action="guest"
        className="world-preview world-card"
        style={world ? (worldVars(world) as CSSProperties) : undefined}
      >
        {/* WCAG 2.5.3 (axe gate 2026-12-22): intent as sr-only
            prefix instead of an aria-label that excluded the
            card's visible text from its accessible name. */}
        <span className="sr-only">
          {`${journey?.previewLabel ?? dict.gallerySeeSample}: ${starterName} — `}
        </span>
        {world?.layout === "pattern" && (
          <span className="world-pattern-band" aria-hidden>
            <WorldMotif layout="pattern" className="h-7 w-48" />
          </span>
        )}
        {/* Hero box: globals.css .world-preview .world-hero
            fixed heights (8.5rem, arch 9.5rem, frame 8rem)
            already reserve it — no inline duplicate to drift. */}
        <span className={`world-hero world-hero-${world?.hero ?? "full-bleed"} ds-grain block`} aria-hidden>
          <PersonaPhoto
            persona={PHOTO_FOR[key] ?? "hero"}
            priority={priority}
            sizes="(max-width:719px) calc(100vw - 76px), (max-width:1023px) calc(50vw - 56px), 445px"
          />
          {world?.layout === "numeral" && <span className="world-numeral" dir="ltr">30</span>}
          <span data-sample-badge className="absolute bottom-3 start-3 rounded-full border bg-[var(--chrome-surface)] px-2.5 py-1 text-xs font-bold" style={{ borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}>
            {lang === "ar" ? "نموذج" : "Sample"}
          </span>
          <span aria-hidden="true" className="world-preview-open absolute bottom-3 end-3 rounded-full px-2.5 py-1 text-xs font-bold">
            {journey?.previewLabel ?? dict.gallerySeeSample}
          </span>
        </span>
        <span className="block px-5 pb-6 pt-4 text-center">
          {world && <WorldMotif layout={world.layout} className="mx-auto h-7 w-24" />}
          {world && <span className="world-eyebrow mt-2 block">{dict[world.eyebrowKey]}</span>}
          <span className={`mt-2 block break-words ${world ? `world-name-${world.typeVoice}` : "font-script template-live-name"}`}>
            {sample ? dict[sample.nameKey] : starterName}
          </span>
          {world && (
            <span className="world-card-when mt-3 block">
              <span className="block text-sm font-semibold">{worldDateLabel(world, dict, lang)}</span>
              <span className="mt-0.5 block text-[0.8125rem]" style={{ color: world.palette.muted }}>
                {dict[world.venueKey]}
              </span>
            </span>
          )}
        </span>
      </Link>
      {/* Action two: start with this world — the one next step
          under the preview. No third choice competes. */}
      <div className="template-live-body flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          href={startHref}
          data-world-action="start"
          className="template-start inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-bold"
          style={world ? { borderColor: world.palette.accent } : undefined}
        >
          {dict.galleryStartWith}
          <span className="sr-only">: {starterName}</span>
        </Link>
      </div>
    </article>
  );
}
