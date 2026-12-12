"use client";

/**
 * Step 2 — the LOOK (Wave 6 P2 split of NewEventForm.tsx). Built-in
 * flow: one card per venue of the chosen shape. Hall-type flow: the
 * picked hall with its segment notes. Custom flow: the three
 * round-venue looks for the custom hall. Moved verbatim; no copy,
 * class, or behaviour change.
 */
import { SeatMap, deepGold } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import { formatSeatCount, formatTableCount, venueCity, venueName, venueTagline } from "@/lib/i18n-client";
import { DEFAULT_EVENT_THEME, type TableWithSeats } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";
import { expandTablePreviews } from "@/lib/shared/table-preview";

export default function StepLook({
  form,
  layouts,
}: {
  form: NewEventFormState;
  layouts: Record<string, TableWithSeats[]>;
}) {
  const {
    dict,
    lang,
    venues,
    setStep,
    customActive,
    selected,
    shape,
    venueId,
    linkMode,
    customPreview,
    customTheme,
    setCustomTheme,
    orderedVenues,
    themeLine,
    pickVenue,
    previewTheme,
    // Phase 3 (M2): a no-hall event has no layout preview to show.
    noHall,
    // Step 9 (item 8): a seating-off template fill keeps the hall
    // but is born with zero tables.
    seatingOff,
  } = form;
  // The no-hall note wears the theme the event will actually render
  // with (the product default), never a venue's theme.
  const noHallTheme = previewTheme(DEFAULT_EVENT_THEME);
  // Step 9 (item 8): the seating-off line wears the picked hall's
  // theme (the hall whose seats are off), falling back to the
  // product default before any hall is picked.
  const seatingOffTheme = previewTheme(selected?.theme ?? DEFAULT_EVENT_THEME);
  return (
    <>
      <p className="mt-8">
        <button
          type="button"
          onClick={() => (customActive ? setStep("review") : setStep(1))}
          className="text-sm underline"
        >
          ← {customActive ? dict.checkMapTitle : dict.backToShape}
        </button>
      </p>
      {/* Step 9 (item 8): the seating-off state, named once at the
          top of the step — the branches below show no table map and
          no seat/table counts while it is set, so the step never
          shows seats the event will not have. */}
      {seatingOff && (
        <div
          className="mt-4 rounded-2xl border p-5"
          style={{
            borderColor: `${seatingOffTheme.gold}44`,
            background: seatingOffTheme.surface,
            color: seatingOffTheme.ink,
          }}
        >
          <p className="text-sm font-semibold">{dict.seatingOffWhat}</p>
        </div>
      )}
      {noHall ? (
        <div
          className="mt-4 rounded-2xl border p-5"
          style={{
            borderColor: `${noHallTheme.gold}44`,
            background: noHallTheme.surface,
            color: noHallTheme.ink,
          }}
        >
          <p className="font-serif text-2xl font-semibold">{dict.noHall}</p>
          <p className="mt-1 text-sm opacity-70">{dict.noHallThemeNote}</p>
          <p className="mt-2 text-sm opacity-70">{dict.noHallLine}</p>
        </div>
      ) : selected?.hallType ? (
        <div
          className="mt-4 rounded-2xl border p-5"
          style={{
            borderColor: `${previewTheme(selected.theme).gold}44`,
            background: previewTheme(selected.theme).surface,
            // F-A (v2.24): a themed surface needs its themed ink —
            // in light mode a Gala/Cabaret panel is a dark surface
            // under dark body ink, so the name + tagline vanish.
            color: previewTheme(selected.theme).ink,
          }}
        >
          <p className="font-serif text-2xl font-semibold">
            <SansDigits text={venueName(selected, lang)} />
          </p>
          <p className="mt-1 text-sm opacity-70">{venueTagline(selected, lang)}</p>
          {/* Step 9 (item 8): no counts while seating is off — the
              hall keeps its venue, but "120 seats · 10 tables"
              counts tables the event will not have. */}
          {!seatingOff && (
            <p className="mt-2 text-sm font-semibold">
              {formatSeatCount(selected.capacity, lang)}
              {" · "}
              {formatTableCount(layouts[selected.id]?.length ?? 0, lang)}
            </p>
          )}
          {selected.hallType === "banquet" && (
            <p className="mt-2 text-sm opacity-70">{dict.hostAssignedNote}</p>
          )}
          <p className="mt-2 text-sm opacity-70">
            {linkMode === "private" ? dict.linkPrivateGuide : dict.linkGeneralGuide}
          </p>
          {/* Step 9 (item 8): no table map while seating is off. */}
          {!seatingOff && (
            <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: previewTheme(selected.theme).bg }}>
              <SeatMap
                tables={expandTablePreviews(layouts[selected.id] ?? [])}
                theme={previewTheme(selected.theme)}
                features={selected.features}
                compact
                showLegend={false}
              />
            </div>
          )}
        </div>
      ) : customActive ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {orderedVenues(venues.filter((v) => !v.isCustom && v.layout === "round")).map((venue) => (
            <button
              key={venue.id}
              type="button"
              onClick={() => setCustomTheme(venue.theme)}
              className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
              style={{
                borderColor:
                  JSON.stringify(venue.theme) === JSON.stringify(customTheme)
                    ? previewTheme(venue.theme).gold
                    : `${previewTheme(venue.theme).gold}44`,
                background: previewTheme(venue.theme).surface,
                // F-A (v2.24): themed surface ⇒ themed ink.
                color: previewTheme(venue.theme).ink,
                boxShadow:
                  JSON.stringify(venue.theme) === JSON.stringify(customTheme)
                    ? `0 0 0 2px ${previewTheme(venue.theme).gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                    : undefined,
              }}
            >
              {/* Step 9 (item 8): the theme card shows the custom
                  hall's map only while seating is on — with seating
                  off the event has no tables to draw. The theme
                  choice itself stays: the look is still picked. */}
              {!seatingOff && (
                <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
                  <SeatMap
                    tables={customPreview}
                    theme={previewTheme(venue.theme)}
                    features={venue.features}
                    compact
                    showLegend={false}
                  />
                </div>
              )}
              <span className="block p-4">
                <span className="block font-serif text-2xl font-semibold">
                  <SansDigits text={venueName(venue, lang)} />
                </span>
                <span
                  className="mt-1 block text-sm font-semibold"
                  style={{ color: deepGold(previewTheme(venue.theme)) }}
                >
                  {themeLine(venue)}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {orderedVenues(venues.filter((venue) => !venue.isCustom && venue.layout === shape)).map((venue) => (
              <button
                key={venue.id}
                type="button"
                onClick={() => pickVenue(venue)}
                className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
                style={{
                  borderColor:
                    venue.id === venueId
                      ? previewTheme(venue.theme).gold
                      : `${previewTheme(venue.theme).gold}44`,
                  background: previewTheme(venue.theme).surface,
                  // F-A (v2.24): themed surface ⇒ themed ink.
                  color: previewTheme(venue.theme).ink,
                  boxShadow:
                    venue.id === venueId
                      ? `0 0 0 2px ${previewTheme(venue.theme).gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                      : undefined,
                }}
              >
                {/* Step 9 (item 8): no table map on any card while
                    seating is off — seatingOff survives a venue
                    switch, so every card's map would show tables
                    the event will not have. Name / city / capacity
                    / theme stay: the choice is the hall's look. */}
                {!seatingOff && (
                  <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
                    <SeatMap
                      tables={expandTablePreviews(layouts[venue.id] ?? [])}
                      theme={previewTheme(venue.theme)}
                      features={venue.features}
                      compact
                      showLegend={false}
                    />
                  </div>
                )}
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
                    {themeLine(venue)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
