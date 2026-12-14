import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { PERSONAS } from "@/lib/shared/persona-front-door";
import PersonaPhoto from "@/components/design/PersonaPhoto";
import Reveal from "@/components/design/Reveal";

/**
 * Persona front door: four doors FIRST — Weddings, Halls & Parties,
 * Conferences, Companies — each its own world; demo below as proof.
 * No price/lock/registration copy.
 * Premium round (2026-12-14): editorial index, not card soup —
 * numbered hairline entries, serif door name, one line, quiet arrow.
 * Token pairs only (globals .persona-door); no hex, no opacity text.
 */
export default function PersonaCards({ dict }: { dict: Dict }) {
  return (
    <section aria-label={dict.personaFrontDoorTitle} className="mt-24 sm:mt-32">
      <div className="text-center">
        <h2 className="section-title">{dict.personaFrontDoorTitle}</h2>
        <p className="lede mx-auto mt-3 max-w-xl">{dict.personaFrontDoorWhat}</p>
      </div>
      <div className="mt-12 grid gap-6 sm:grid-cols-2">
        {PERSONAS.map((persona, i) => (
          <Reveal key={persona.id}>
            <Link href={persona.href} className="ds-door group">
              <span className="ds-door-art ds-grain block">
                <PersonaPhoto persona={persona.id} />
              </span>
              <span className="ds-door-body block">
                <span className="door-num" dir="ltr">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="door-name">{dict[persona.titleKey]}</h3>
                <p className="door-what">{dict[persona.whatKey]}</p>
                <span className="door-open">
                  {dict.personaDoorOpen}
                  <span className="door-arrow" aria-hidden="true">→</span>
                </span>
              </span>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
