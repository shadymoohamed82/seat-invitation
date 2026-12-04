"use client";

/**
 * Step 1 — the SHAPE (Wave 6 P2 split of NewEventForm.tsx). Three
 * cards: round tables, cinema rows, or "My own hall" (custom —
 * describe it, we draw the map), plus the five hall-type cards.
 * Moved verbatim; no copy, class, or behaviour change.
 */
import { SeatMap } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import { venueCity, venueName, venueTagline } from "@/lib/i18n";
import type { TableWithSeats } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";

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
    cinemaDefault,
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
            className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
            style={{
              borderColor: shape === "round" && !customActive ? "#C9A227" : "#C9A22744",
              boxShadow:
                shape === "round" && !customActive
                  ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                  : undefined,
            }}
            aria-label={dict.layoutRound}
          >
            <div className="p-3" style={{ background: previewTheme(roundDefault.theme).bg }}>
              <SeatMap
                tables={layouts[roundDefault.id] ?? []}
                theme={previewTheme(roundDefault.theme)}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-4">
              <span className="block font-serif text-2xl font-semibold">
                {dict.layoutRound}
              </span>
              <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                {dict.shapeRound}
              </span>
            </span>
          </button>
        )}
        {cinemaDefault && (
          <button
            key="shape-cinema"
            type="button"
            onClick={() => {
              discardCustom();
              pickVenue(cinemaDefault);
              setStep(2);
            }}
            className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
            style={{
              borderColor: shape === "cinema" && !customActive ? "#C9A227" : "#C9A22744",
              boxShadow:
                shape === "cinema" && !customActive
                  ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                  : undefined,
            }}
            aria-label={dict.layoutCinema}
          >
            <div className="p-3" style={{ background: previewTheme(cinemaDefault.theme).bg }}>
              <SeatMap
                tables={layouts[cinemaDefault.id] ?? []}
                theme={previewTheme(cinemaDefault.theme)}
                compact
                showLegend={false}
              />
            </div>
            <span className="block p-4">
              <span className="block font-serif text-2xl font-semibold">
                {dict.layoutCinema}
              </span>
              <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                {dict.shapeCinema}
              </span>
            </span>
          </button>
        )}
        {/* v2.6 (P0-5): the five new hall types — each card shows
            its REAL map and one line saying WHO it is for, not
            only what it looks like. Picking one applies its
            segment defaults (gala → private links, theatre →
            gated general link, banquet → host-assigned). */}
        {hallTypeVenues.map((venue) => (
          <button
            key={venue.id}
            type="button"
            onClick={() => {
              discardCustom();
              pickHall(venue);
            }}
            className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
            style={{
              borderColor: venue.id === venueId && !customActive ? "#C9A227" : "#C9A22744",
              boxShadow:
                venue.id === venueId && !customActive
                  ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                  : undefined,
            }}
            aria-label={venueName(venue, lang)}
          >
            <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
              <SeatMap
                tables={layouts[venue.id] ?? []}
                theme={previewTheme(venue.theme)}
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
              <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                {venueTagline(venue, lang)}
              </span>
            </span>
          </button>
        ))}
        <button
          key="shape-custom"
          type="button"
          onClick={startCustom}
          className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
          style={{
            borderColor: customActive ? "#C9A227" : "#C9A22744",
            boxShadow: customActive
              ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
              : undefined,
          }}
          aria-label={dict.customVenueCard}
        >
          <div className="flex min-h-[120px] items-center justify-center p-3" style={{ background: "#FAF6EF" }}>
            <span className="font-serif text-5xl" style={{ color: "#C9A227" }} aria-hidden>
              ✎
            </span>
          </div>
          <span className="block p-4">
            <span className="block font-serif text-2xl font-semibold">
              {dict.customVenueCard}
            </span>
            <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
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
