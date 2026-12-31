import type { CSSProperties } from "react";
import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n-core";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";
import { PERSONA_SAMPLE, worldJourney } from "@/lib/shared/world-journey";
import { sampleHrefFor } from "@/components/templates/template-catalogue";
import type { PersonaId } from "@/lib/shared/persona-front-door";

/**
 * Every persona door is its own world panel (leap slice B):
 * entering weddings, companies, conferences or halls must be
 * unmistakable before a word of the invitation is read. The
 * panel sits ON its world — own ground, motif and 60-30-10 —
 * and answers in that world's words: who it is for, what the
 * guest / attendee / client sees (the ritual), the three-step
 * journey (open the invitation → make it yours → share / run
 * the door), and which extras stay choices. Halls and
 * conferences keep their dict rows; weddings and companies read
 * their journey steps in the same numbered shape. The preview
 * link opens the real invitation; the one gold next step stays
 * the lead card / halls entry below, never competing here.
 * No other persona's starter, words or halls appear in a panel;
 * the quiet switch at the page foot is the only way across.
 */
const DICT_ROWS = {
  halls: [
    ["hallWorldRow1Title", "hallWorldRow1What"],
    ["hallWorldRow2Title", "hallWorldRow2What"],
    ["hallWorldRow3Title", "hallWorldRow3What"],
  ],
  conferences: [
    ["confWorldRow1Title", "confWorldRow1What"],
    ["confWorldRow2Title", "confWorldRow2What"],
    ["confWorldRow3Title", "confWorldRow3What"],
  ],
} as const;

const WORLD_FOR: Record<PersonaId, string> = {
  weddings: "wedding",
  companies: "annual-dinner",
  conferences: "conference",
  halls: "halls",
};

export default function PersonaWorld({
  persona,
  dict,
  lang,
}: {
  persona: PersonaId;
  dict: Dict;
  lang: Lang;
}) {
  const world = occasionWorld(WORLD_FOR[persona])!;
  const journey = worldJourney(PERSONA_SAMPLE[persona], lang);
  const rows =
    persona === "halls" || persona === "conferences"
      ? DICT_ROWS[persona].map(([titleKey, whatKey]) => ({
          title: dict[titleKey],
          what: dict[whatKey],
        }))
      : journey.steps.map((s) => ({ title: s.title, what: s.what }));
  return (
    <section
      className="world-panel"
      data-persona-world={persona}
      data-world={world.layout}
      data-palette={world.key}
      style={worldVars(world) as CSSProperties}
    >
      <p className="world-panel-motif" aria-hidden="true">
        <WorldMotif layout={world.layout} className="mx-auto h-9 w-32" />
      </p>
      <p className="mt-5 text-center text-2xl font-extrabold tracking-tight">
        {journey.who}
      </p>
      <p className="world-panel-what mx-auto mt-2 max-w-xl text-center leading-relaxed">
        {journey.ritual}
      </p>
      {/* Declutter r3: previews carry the choice — who + ritual
          lead, the three rows + opt-ins are summary-then-detail
          (one-line journey as summary), cards rise. */}
      <details data-persona-journey-details className="mx-auto mt-5 max-w-xl">
        <summary className="flex min-h-11 cursor-pointer items-center justify-center text-center text-sm font-semibold">
          {journey.shortJourney}
        </summary>
      <ol className="mx-auto mt-2 max-w-xl text-start">
        {rows.map((row, i) => (
          <li key={row.title} className="world-panel-row">
            <span className="world-panel-num" dir="ltr" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>
              <span className="block text-xl font-extrabold tracking-tight">
                {row.title}
              </span>
              <span className="world-panel-what mt-1 block text-[0.9375rem] leading-relaxed">
                {row.what}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="world-panel-what mx-auto mt-5 max-w-xl text-center text-sm leading-relaxed">
        {journey.optIns}
      </p>
      </details>
      <p className="mt-4 text-center">
        <Link
          href={sampleHrefFor(PERSONA_SAMPLE[persona], lang)}
          className="world-panel-sample inline-flex min-h-11 items-center text-sm font-bold"
        >
          {journey.previewLabel}
        </Link>
      </p>
    </section>
  );
}
