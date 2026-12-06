"use client";

/**
 * Step 1 — the SHAPE (Wave 6 P2 split of NewEventForm.tsx). Two
 * cards: round tables, or "My own hall" (custom — describe it, we
 * draw the map), plus the four hall-type cards. Moved verbatim; no
 * copy, class, or behaviour change.
 */
import { SeatMap, deepGold } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import { venueCity, venueName, venueTagline } from "@/lib/i18n-client";
import type { TableWithSeats } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";
import { expandTablePreviews } from "./tablePreview";

export default function StepShape({
  form,
  layouts,
}: {
  form: NewEventFormState;
  /** One layout preview per venue — the venue changes the SHAPE, so
   * each card shows its own map (v1.2). Custom venues draw their
   * stored generated map (v2.3). */
  layouts: Record<string, TableWithSeats[]>;
}) {
  const {
    dict,
    lang,
    roundDefault,
    hallTypeVenues,
    shape,
    customActive,
    venueId,
    previewTheme,
    discardCustom,
    pickVenue,
    pickHall,
    startCustom,
    setStep,
  } = form;
  // v2.23 tokens: the cards take their gold + surface from the
  // venue's own preview theme, never the hardcoded #C9A227 — the
  // Metropolitan gold is #D4AF37, and in dark mode the card must be
  // the venue's dark surface, not white/#FAF6EF.
  const roundTheme = previewTheme(roundDefault.theme);
  return (
    <>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {roundDefault && (
          <button
            key="shape-round"
            type="button"
            onClick={() => {
              discardCustom();
              pickVenue(roundDefault);
              setStep(2);
            }}
            className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
            style={{
              borderColor: shape === "round" && !customActive ? roundTheme.gold : `${roundTheme.gold}44`,
              background: roundTheme.surface,
              // F-A (v2.24): a themed surface needs its themed ink —
              // in light mode a Gala/Cabaret card is a dark surface
              // under dark body ink, so the name + city line vanish.
              color: roundTheme.ink,
              boxShadow:
                shape === "round" && !customActive
                  ? `0 0 0 2px ${roundTheme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                  : undefined,
            }}
            aria-label={dict.layoutRound}
          >
            <div className="p-3" style={{ background: previewTheme(roundDefault.theme).bg }}>
              <SeatMap
                tables={expandTablePreviews(layouts[roundDefault.id] ?? [])}
                theme={previewTheme(roundDefault.theme)}
                features={roundDefault.features}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-4">
              <span className="block font-serif text-2xl font-semibold">
                {dict.layoutRound}
              </span>
              {/* F16: the round card showed no city/guest-count line
                  while every hall-type card does — same line, same
                  words (venueCity + capacity + dict.guests), from the
                  round default's own venue. Rendering only. */}
              <span className="block text-sm opacity-70">
                {venueCity(roundDefault, lang)} · {roundDefault.capacity} {dict.guests}
              </span>
              <span
                className="mt-1 block text-sm font-semibold"
                style={{ color: deepGold(roundTheme) }}
              >
                {dict.shapeRound}
              </span>
            </span>
          </button>
        )}
        {/* v2.6 (P0-5): the four hall types — each card shows
            its REAL map and one line saying WHO it is for, not
            only what it looks like. Picking one applies its
            segment defaults (gala → private links, banquet →
            host-assigned). */}
        {hallTypeVenues.map((venue) => (
          <button
            key={venue.id}
            type="button"
            onClick={() => {
              discardCustom();
              pickHall(venue);
            }}
            className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
            style={{
              borderColor:
                venue.id === venueId && !customActive
                  ? previewTheme(venue.theme).gold
                  : `${previewTheme(venue.theme).gold}44`,
              background: previewTheme(venue.theme).surface,
              // F-A (v2.24): themed surface ⇒ themed ink (see above).
              color: previewTheme(venue.theme).ink,
              boxShadow:
                venue.id === venueId && !customActive
                  ? `0 0 0 2px ${previewTheme(venue.theme).gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                  : undefined,
            }}
            aria-label={venueName(venue, lang)}
          >
            <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
              <SeatMap
                tables={expandTablePreviews(layouts[venue.id] ?? [])}
                theme={previewTheme(venue.theme)}
                features={venue.features}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-4">
              <span className="block font-serif text-2xl font-semibold">
                <SansDigits text={venueName(venue, lang)} />
              </span>
              <span className="block text-sm opacity-70">
                {venueCity(venue, lang)} · {venue.capacity} {dict.guests}
              </span>
              <span
                className="mt-1 block text-sm font-semibold"
                style={{ color: deepGold(previewTheme(venue.theme)) }}
              >
                {venueTagline(venue, lang)}
              </span>
            </span>
          </button>
        ))}
        <button
          key="shape-custom"
          type="button"
          onClick={startCustom}
          className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
          style={{
            borderColor: customActive ? roundTheme.gold : `${roundTheme.gold}44`,
            background: roundTheme.surface,
            // F-A (v2.24): themed surface ⇒ themed ink (see above).
            color: roundTheme.ink,
            boxShadow: customActive
              ? `0 0 0 2px ${roundTheme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
              : undefined,
          }}
          aria-label={dict.customVenueCard}
        >
          <div
            className="flex min-h-[120px] items-center justify-center p-3"
            // F-A (v2.24): themed surface ⇒ themed ink (the ✎ glyph
            // carries its own gold, but the rule is uniform).
            style={{ background: roundTheme.surface, color: roundTheme.ink }}
          >
            <span className="font-serif text-5xl" style={{ color: roundTheme.gold }} aria-hidden>
              ✎
            </span>
          </div>
          <span className="block p-4">
            <span className="block font-serif text-2xl font-semibold">
              {dict.customVenueCard}
            </span>
            <span
              className="mt-1 block text-sm font-semibold"
              style={{ color: deepGold(roundTheme) }}
            >
              {dict.customVenueLine}
            </span>
          </span>
        </button>
      </div>
      {/* v2.4 (item 4): custom halls are HIDDEN from this picker —
          a custom hall described before on this deployment must
          not appear here for anyone (Shady's call: the v2.3
          "Saved halls" decision is reversed). A custom hall is
          reachable only through Duplicate, until host accounts
          exist. The v2.3.1 startup cleanup in demo.ts stays as a
          safety net for stray test halls. */}
    </>
  );
}
