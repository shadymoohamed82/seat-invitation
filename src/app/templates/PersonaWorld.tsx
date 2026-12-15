import type { Dict } from "@/lib/i18n-core";
import WorldMotif from "@/components/templates/WorldMotif";
import { occasionWorld } from "@/lib/shared/occasion-worlds";

/**
 * Halls + conferences persona worlds (close-round e, paper first):
 * each door is its own calm editorial index — three numbered
 * hairline rows naming what this world gives its owner, then the
 * ONE gold next step the gallery already renders below (open my
 * halls / start with the conference template). No other persona's
 * starter, words or halls appear here; the quiet switch at the
 * page foot is the only way across worlds.
 *
 * Paper screen — Halls & Parties (390px):
 *   Halls & Parties / one line / gold hairline
 *   01 Your halls, remembered — setups, photos, past nights
 *   02 Every client night in one tap — start from the hall
 *   03 The door, handled — entry codes, counts at a glance
 *   [ Open my halls ]            <- the one next step
 * Paper screen — Conferences (390px):
 *   Conferences / one line / hairline
 *   01 Attendees, invited by name — a private link each
 *   02 A door that keeps up — scan, count, no queue soup
 *   03 Numbers your team can read — confirmed, arrived, pending
 *   Conference starter chips + [ Start with this template ]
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
  const world = occasionWorld(persona === "halls" ? "halls" : "conference");
  return (
    <>
    {world && (
      <p className="mt-10 text-center" style={{ color: world.palette.accent }} aria-hidden>
        <WorldMotif layout={world.layout} className="mx-auto h-9 w-32" />
      </p>
    )}
    <ol className="mx-auto mt-8 max-w-xl text-start">
      {WORLDS[persona].map(([titleKey, whatKey], i) => (
        <li
          key={titleKey}
          className="hairline-rule flex gap-5 py-5 first:border-t-0 first:pt-0"
        >
          <span className="shrink-0 pt-1.5 text-[0.6875rem] font-semibold tracking-[0.28em]" style={{ color: "var(--chrome-accent-strong)" }} dir="ltr" aria-hidden="true">
            {String(i + 1).padStart(2, "0")}
          </span>
          <span>
            <span className="block font-serif text-xl font-semibold">
              {dict[titleKey]}
            </span>
            <span className="chrome-ink-2 mt-1 block text-[0.9375rem] leading-relaxed">
              {dict[whatKey]}
            </span>
          </span>
        </li>
      ))}
    </ol>
    </>
  );
}
