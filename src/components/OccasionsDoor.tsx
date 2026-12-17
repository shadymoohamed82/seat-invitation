import Link from "next/link";
import type { CSSProperties } from "react";
import type { Dict } from "@/lib/i18n-core";
import {
  OCCASION_GROUPS,
  occasionStartHref,
  occasionsInGroup,
} from "@/lib/shared/occasions-door";
import { sampleHref } from "@/lib/shared/template-sample";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import type { AtmospherePersona } from "@/components/design/Atmosphere";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import Reveal from "@/components/design/Reveal";
import { QUIET_OCCASION_KEYS } from "@/lib/shared/focus-order";

/**
 * Homepage occasions door — FIX round (slice D; last round's
 * verdict: text rows under two group photos, every occasion the
 * same shape). Now each occasion is a miniature live-sample
 * preview wearing its own world: its own photo (own fallback
 * art beneath) in its own shape — wedding arch, henna pattern
 * band, birthday numeral field, baby scallop — on its measured
 * 60-30-10 ground, name in its type voice, motif as the one
 * distinct ornament. Emotion first (the picture), then one
 * line, then the two calm actions: see the sample / start
 * yours. Choice diet: two family groups, 4 + 3, never a wall
 * of seven identical rows. Persona-true copy stays: one link,
 * simple confirmation, hall/seating/meals opt-in only.
 * No price/lock/registration copy, no internal badges.
 * Slice I (Shady 2026-12-15): quiet, not deleted — collapsed
 * under the core four and the organizer band; the wedding
 * card leaves this index (its core door stands above), the
 * six quiet occasions keep sample + start inside.
 */
const PHOTO_FOR: Record<string, AtmospherePersona> = {
  wedding: "weddings",
  engagement: "engagement",
  "katb-kitab": "katb-kitab",
  henna: "henna",
  birthday: "birthday",
  graduation: "graduation",
  "baby-shower": "baby-shower",
};

export default function OccasionsDoor({ dict }: { dict: Dict }) {
  return (
    <section
      id="more-occasions"
      aria-label={dict.occasionsQuietTitle}
      data-occasions-door
      className="mx-auto mt-12 max-w-3xl scroll-mt-8 sm:mt-16"
    >
      <details className="chrome-card p-5 sm:p-7">
        <summary className="cursor-pointer list-none text-center [&::-webkit-details-marker]:hidden">
          <span className="eyebrow eyebrow-gold block">{dict.occasionsEyebrow}</span>
          <span className="chrome-title mt-2 block text-2xl">{dict.occasionsQuietTitle}</span>
          <span className="chrome-ink-2 mx-auto mt-2 block max-w-xl text-sm leading-relaxed">
            {dict.occasionsQuietWhat}
          </span>
          <span aria-hidden="true" className="mt-3 block text-lg leading-none">⌄</span>
        </summary>

      <div className="mt-10 grid items-start gap-12 sm:grid-cols-2 sm:gap-8">
        {OCCASION_GROUPS.map((group, gi) => (
          <Reveal key={group.id} delay={gi * 90}>
            <div
              className={`ds-occasion-art ds-grain ds-occasion-art-${group.id}`}
              aria-hidden="true"
            >
              <PersonaPhoto persona={group.photo} sizes="(max-width: 640px) 100vw, 50vw" />
            </div>
            <h3 className="eyebrow eyebrow-gold mt-6">{dict[group.titleKey]}</h3>
            <ul className="mt-4 grid gap-3">
              {occasionsInGroup(group.id).filter((o) => (QUIET_OCCASION_KEYS as readonly string[]).includes(o.key)).map((occasion) => {
                const world = occasionWorld(occasion.key)!;
                return (
                  <li
                    key={occasion.key}
                    className="ds-occ-card"
                    data-occasion={occasion.key}
                    data-world={world.layout}
                    style={worldVars(world) as CSSProperties}
                  >
                    <Link
                      href={sampleHref(occasion.key)}
                      className={`ds-occ-thumb ds-occ-thumb-${world.layout}`}
                      aria-label={`${dict.gallerySeeSample}: ${dict[occasion.nameKey]}`}
                    >
                      <PersonaPhoto
                        persona={PHOTO_FOR[occasion.key]}
                        sizes="(max-width: 640px) 112px, 128px"
                      />
                      {world.layout === "numeral" && (
                        <span className="ds-occ-numeral" dir="ltr" aria-hidden="true">30</span>
                      )}
                      <span className="ds-occ-motif" aria-hidden="true">
                        <WorldMotif layout={world.layout} className="h-5 w-14" />
                      </span>
                    </Link>
                    <div className="min-w-0">
                      <p className={`ds-occ-name world-name-${world.typeVoice}`}>
                        {dict[occasion.nameKey]}
                      </p>
                      <p className="ds-occ-what">{dict[occasion.whatKey]}</p>
                      <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                        <Link
                          href={sampleHref(occasion.key)}
                          className="ds-occ-sample"
                          aria-label={`${dict.gallerySeeSample}: ${dict[occasion.nameKey]}`}
                        >
                          {dict.gallerySeeSample}
                        </Link>
                        <Link
                          href={occasionStartHref(occasion)}
                          className="ds-occasion-start"
                          aria-label={`${dict.occasionsStart}: ${dict[occasion.nameKey]}`}
                        >
                          {dict.occasionsStart}
                          <span className="door-arrow" aria-hidden="true">→</span>
                        </Link>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        ))}
      </div>
      </details>
    </section>
  );
}
