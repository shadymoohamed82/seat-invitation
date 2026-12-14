import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { PERSONAS } from "@/lib/shared/persona-front-door";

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
    <section aria-label={dict.personaFrontDoorTitle} className="mt-16 sm:mt-20">
      <div className="text-center">
        <h2 className="section-title">{dict.personaFrontDoorTitle}</h2>
        <p className="lede mx-auto mt-3 max-w-xl">{dict.personaFrontDoorWhat}</p>
      </div>
      <div className="mt-10 grid gap-x-12 sm:grid-cols-2">
        {PERSONAS.map((persona, i) => (
          <Link key={persona.id} href={persona.href} className="persona-door group">
            <span className="door-num" dir="ltr">
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="door-name">{dict[persona.titleKey]}</h3>
            <p className="door-what">{dict[persona.whatKey]}</p>
            <span className="door-open">
              {dict.personaDoorOpen}
              <span className="door-arrow" aria-hidden="true">→</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
