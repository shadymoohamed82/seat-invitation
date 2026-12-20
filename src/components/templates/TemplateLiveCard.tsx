import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import type { StarterFacts } from "@/lib/shared/persona-front-door";
import { sampleForKey, sampleHref, type SampleKey } from "@/lib/shared/template-sample";
import { occasionWorld, worldDateLabel, worldVars } from "@/lib/shared/occasion-worlds";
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
const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings",
  "annual-dinner": "companies",
  "standing-reception": "halls",
  conference: "conferences",
  engagement: "engagement", "katb-kitab": "katb-kitab", henna: "henna",
  birthday: "birthday", graduation: "graduation", "baby-shower": "baby-shower",
};

const DESC_KEYS: Record<string, keyof Dict> = {
  wedding: "starterWeddingDesc",
  engagement: "starterEngagementDesc",
  "katb-kitab": "starterKatbKitabDesc",
  henna: "starterHennaDesc",
  birthday: "starterBirthdayDesc",
  graduation: "starterGraduationDesc",
  "baby-shower": "starterBabyShowerDesc",
  "annual-dinner": "starterAnnualDinnerDesc",
  conference: "starterConferenceDesc",
  "standing-reception": "starterStandingReceptionDesc",
};

export default function TemplateLiveCard({
  starterId,
  starterName,
  dict,
  lang,
}: {
  starterId: string;
  starterName: string;
  snapshot: StarterFacts;
  dict: Dict;
  lang: Lang;
}) {
  const key = starterId.replace("builtin-", "");
  const sample = sampleForKey(key);
  const world = occasionWorld(key);
  const descKey = DESC_KEYS[key];
  const journey = sample ? worldJourney(sample.key, lang) : null;
  return (
    <article className="template-live" data-template-live={key} data-world={world?.layout}>
      <Link
        href={sampleHref(key as SampleKey)}
        className="world-preview world-card"
        style={world ? (worldVars(world) as CSSProperties) : undefined}
        aria-label={`${journey?.previewLabel ?? dict.gallerySeeSample}: ${starterName}`}
      >
        {world?.layout === "pattern" && (
          <span className="world-pattern-band" aria-hidden>
            <WorldMotif layout="pattern" className="h-7 w-48" />
          </span>
        )}
        <span className={`world-hero world-hero-${world?.hero ?? "full-bleed"} ds-grain block`} aria-hidden>
          <PersonaPhoto persona={PHOTO_FOR[key] ?? "hero"} sizes="(max-width:640px) 100vw, 340px" />
          {world?.layout === "numeral" && <span className="world-numeral" dir="ltr">30</span>}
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
          <span className="template-live-badge">{dict.samplePreviewBadge}</span>
        </span>
        {journey && world && (
          <span
            className="block px-5 py-3 text-center text-sm font-bold"
            style={{ background: world.palette.soft, color: world.palette.ink }}
          >
            {journey.previewLabel}
            <span className="mt-0.5 block text-[0.8125rem] font-semibold" style={{ color: world.palette.muted }}>
              {journey.ritual}
            </span>
          </span>
        )}
      </Link>
      <div className="template-live-body">
        <h2 className="door-name">{starterName}</h2>
        {descKey && (
          <p className="chrome-ink-2 mt-3 max-w-md leading-relaxed">{dict[descKey]}</p>
        )}
        {journey && (
          <p className="chrome-ink-2 mt-3 text-sm font-semibold leading-relaxed">
            {journey.shortJourney}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Link
            href={sampleHref(key as SampleKey)}
            className="btn-gold inline-block rounded-full px-5 py-3 text-sm font-bold tracking-wide"
          >
            {journey?.previewLabel ?? dict.gallerySeeSample}
          </Link>
          <Link
            href={["wedding", "engagement", "birthday", "graduation"].includes(key)
              ? `/studio?occasion=${encodeURIComponent(key)}`
              : `/events/new?template=${encodeURIComponent(starterId)}`}
            className="quiet-link inline-flex min-h-11 items-center text-sm font-semibold"
          >
            {dict.galleryStartWith}
          </Link>
        </div>
      </div>
    </article>
  );
}
