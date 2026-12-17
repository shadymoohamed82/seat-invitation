import Link from "next/link";
import type { CSSProperties } from "react";
import type { Dict, Lang } from "@/lib/i18n-core";
import { PERSONAS, type PersonaId } from "@/lib/shared/persona-front-door";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import Reveal from "@/components/design/Reveal";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars, type WorldKey } from "@/lib/shared/occasion-worlds";

/**
 * Persona front door: four doors FIRST — Weddings, Halls & Parties,
 * Conferences, Companies — each its own world; demo below as proof.
 * No price/lock/registration copy.
 * Slice D: each door wears its world, not one arch four times —
 * weddings arch-topped with the arch motif, halls framed like
 * the room itself, conferences agenda-ruled, companies ledger-
 * ruled; the motif medallion on the art is the one distinct
 * element, the accent stays ~10% (number, motif, arrow).
 * Token pairs only; world grounds stay on the art, never behind
 * body copy, so light/dark chrome keeps its contrast.
 */
const WORLD_FOR: Record<PersonaId, WorldKey> = {
  weddings: "wedding",
  halls: "halls",
  conferences: "conference",
  companies: "annual-dinner",
};

const ORGANISING_DOOR = {
  en: "I am organising an occasion",
  ar: "أنا بنظّم مناسبة",
} as const;

export default function PersonaCards({ dict, lang = "en" }: { dict: Dict; lang?: Lang }) {
  // Check6-C rhythm: proof -> choice without a 96/128px void;
  // 64/80px keeps premium air, stranger reaches doors sooner.
  return (
    <section aria-label={dict.personaFrontDoorTitle} className="mt-10 sm:mt-12">
      <div className="text-center">
        {/* Judged: frame the choice as the organising door of the
            platform map, so the four worlds read as one door's
            choices — not a second, competing "who are you". */}
        <p data-organising-door className="eyebrow eyebrow-gold">{ORGANISING_DOOR[lang]}</p>
        <h2 className="section-title mt-2">{dict.personaFrontDoorTitle}</h2>
        <p className="lede mx-auto mt-3 max-w-xl">{dict.personaFrontDoorWhat}</p>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 sm:gap-6">
        {PERSONAS.map((persona, i) => {
          const world = occasionWorld(WORLD_FOR[persona.id])!;
          return (
            <Reveal key={persona.id} delay={i * 90}>
              <Link
                href={persona.href}
                className="ds-door group"
                data-persona-door={persona.id}
                data-world={world.layout}
                style={worldVars(world) as CSSProperties}
              >
                <span className={`ds-door-art ds-door-art-${persona.id} ds-grain block`} style={{ height: "7.5rem" }}>
                  <PersonaPhoto persona={persona.id} />
                  <span className="ds-door-motif" aria-hidden="true">
                    <WorldMotif layout={world.layout} className="h-6 w-20" />
                  </span>
                </span>
                <span className="ds-door-body block">
                  <span className="door-num ds-door-num" dir="ltr">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="door-name">{dict[persona.titleKey]}</h3>
                  <p className="door-what line-clamp-3">{dict[persona.whatKey]}</p>
                  <span className="door-open">
                    {dict.personaDoorOpen}
                    <span className="door-arrow" aria-hidden="true">→</span>
                  </span>
                </span>
              </Link>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}
