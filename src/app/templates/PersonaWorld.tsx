import type { CSSProperties } from "react";
import type { Dict } from "@/lib/i18n-core";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld, worldVars } from "@/lib/shared/occasion-worlds";

/**
 * Halls + conferences persona worlds: each door is its own calm
 * editorial index — three numbered hairline rows naming what
 * this world gives its owner, then the ONE gold next step the
 * gallery already renders below (open my halls / start with
 * the conference template). No other persona's starter, words
 * or halls appear here; the quiet switch at the page foot is
 * the only way across worlds.
 * Slice D: the index now sits ON its world — halls on their
 * dark framed-room ground with the hallframe motif, conferences
 * on agenda paper with the agenda motif — so the two doors are
 * told apart by composition and colour before a word is read
 * (60 ground / 30 ink / 10 accent, accent = numbers + motif).
 */
const WORLDS = {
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

export default function PersonaWorld({
  persona,
  dict,
}: {
  persona: "halls" | "conferences";
  dict: Dict;
}) {
  const world = occasionWorld(persona === "halls" ? "halls" : "conference")!;
  return (
    <section
      className="world-panel"
      data-persona-world={persona}
      data-world={world.layout}
      style={worldVars(world) as CSSProperties}
    >
      <p className="world-panel-motif" aria-hidden="true">
        <WorldMotif layout={world.layout} className="mx-auto h-9 w-32" />
      </p>
      <ol className="mx-auto mt-6 max-w-xl text-start">
        {WORLDS[persona].map(([titleKey, whatKey], i) => (
          <li key={titleKey} className="world-panel-row">
            <span className="world-panel-num" dir="ltr" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>
              <span className="block font-serif text-xl font-semibold">
                {dict[titleKey]}
              </span>
              <span className="world-panel-what mt-1 block text-[0.9375rem] leading-relaxed">
                {dict[whatKey]}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
