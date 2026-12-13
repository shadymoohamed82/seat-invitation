import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { PERSONAS } from "@/lib/shared/persona-front-door";

/**
 * Persona front door (Wave 3 Slice 4, audit T5 / atlas W3-05):
 * four doors FIRST on the homepage — Weddings, Halls & Parties,
 * Conferences, Companies — each leading to its template gallery
 * (hall owners to my-halls) with its own vocabulary. The demo
 * invitation follows below as proof; it is no longer the whole
 * front door. No price, lock or registration copy here: the demo
 * stays open and the gallery is readable before sign-in.
 *
 * Visual: the existing card grammar (hairline gold border, one
 * soft shadow, serif title) — recommended shape, reversible,
 * queued for Shady's end review.
 */
export default function PersonaCards({ dict }: { dict: Dict }) {
  return (
    <section aria-label={dict.personaFrontDoorTitle} className="mt-8">
      <h2 className="font-serif text-3xl font-semibold">
        {dict.personaFrontDoorTitle}
      </h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed opacity-70">
        {dict.personaFrontDoorWhat}
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {PERSONAS.map((persona) => (
          <Link
            key={persona.id}
            href={persona.href}
            className="group rounded-3xl border p-5 shadow-sm transition hover:shadow-md"
            style={{ borderColor: "#C9A22766" }}
          >
            <h3 className="font-serif text-2xl font-semibold">
              {dict[persona.titleKey]}
            </h3>
            <p className="mt-2 text-sm leading-relaxed opacity-75">
              {dict[persona.whatKey]}
            </p>
            <span
              className="mt-4 inline-block rounded-full border px-4 py-2 text-sm font-bold"
              style={{ borderColor: "#C9A22788", color: "#8A6D1B" }}
            >
              {dict.personaDoorOpen}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
