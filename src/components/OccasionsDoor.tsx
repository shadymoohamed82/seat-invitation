import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import {
  OCCASION_GROUPS,
  occasionStartHref,
  occasionsInGroup,
} from "@/lib/shared/occasions-door";
import { sampleHref } from "@/lib/shared/template-sample";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld } from "@/lib/shared/occasion-worlds";
import Reveal from "@/components/design/Reveal";

/**
 * Homepage occasions door (market-readiness, Shady 2026-12-14):
 * individuals beside professionals, without clutter. The four
 * persona doors above stay their own worlds; this is a quiet
 * editorial index — two family groups, hairline rows, one line
 * per occasion, sample + start as calm text actions (gold stays
 * the doors' accent, ~10%). Persona-true default in the copy:
 * one link, simple confirmation, hall/seating/meals opt-in only.
 * No price/lock/registration copy.
 */
export default function OccasionsDoor({ dict }: { dict: Dict }) {
  return (
    <section
      aria-label={dict.occasionsTitle}
      data-occasions-door
      className="mt-24 sm:mt-32"
    >
      <div className="text-center">
        <p className="eyebrow eyebrow-gold">{dict.occasionsEyebrow}</p>
        <h2 className="section-title mt-3">{dict.occasionsTitle}</h2>
        <p className="lede mx-auto mt-3 max-w-xl">{dict.occasionsWhat}</p>
      </div>

      <div className="mt-12 grid gap-12 sm:grid-cols-2 sm:gap-8">
        {OCCASION_GROUPS.map((group) => (
          <Reveal key={group.id}>
            <div className="ds-occasion-art ds-grain" aria-hidden="true">
              <PersonaPhoto persona={group.photo} sizes="(max-width: 640px) 100vw, 50vw" />
            </div>
            <h3 className="eyebrow eyebrow-gold mt-6">{dict[group.titleKey]}</h3>
            <ul className="mt-2">
              {occasionsInGroup(group.id).map((occasion) => (
                <li key={occasion.key} className="ds-occasion-row" data-occasion={occasion.key} data-world={occasionWorld(occasion.key)?.layout}>
                  <p className="ds-occasion-name flex items-center gap-3">
                    <span aria-hidden style={{ color: occasionWorld(occasion.key)?.palette.accent }}>
                      <WorldMotif layout={occasionWorld(occasion.key)!.layout} className="h-6 w-16" />
                    </span>
                    {dict[occasion.nameKey]}
                  </p>
                  <p className="ds-occasion-what">{dict[occasion.whatKey]}</p>
                  <p className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                    <Link
                      href={sampleHref(occasion.key)}
                      className="quiet-link font-semibold"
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
                </li>
              ))}
            </ul>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
