"use client";

/**
 * Step 2 — the LOOK (Wave 6 P2 split of NewEventForm.tsx). Built-in
 * flow: one card per venue of the chosen shape. Hall-type flow: the
 * picked hall with its segment notes. Custom flow: the three
 * round-venue looks for the custom hall. Moved verbatim; no copy,
 * class, or behaviour change.
 */
import { SeatMap } from "@/components/SeatMap";
import { SansDigits } from "@/components/ui";
import { formatSeatCount, formatTableCount, venueCity, venueName, venueTagline } from "@/lib/i18n";
import type { TableWithSeats } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";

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
  } = form;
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
      {selected?.hallType ? (
        <div className="mt-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
          <p className="font-serif text-2xl font-semibold">
            <SansDigits text={venueName(selected, lang)} />
          </p>
          <p className="mt-1 text-sm opacity-70">{venueTagline(selected, lang)}</p>
          <p className="mt-2 text-sm font-semibold">
            {formatSeatCount(selected.capacity, lang)}
            {" · "}
            {formatTableCount(layouts[selected.id]?.length ?? 0, lang)}
          </p>
          {selected.hallType === "theatre" && (
            <p className="mt-2 text-sm opacity-70">{dict.theatreLinkNote}</p>
          )}
          {selected.hallType === "banquet" && (
            <p className="mt-2 text-sm opacity-70">{dict.hostAssignedNote}</p>
          )}
          <p className="mt-2 text-sm opacity-70">
            {linkMode === "private" ? dict.linkPrivateGuide : dict.linkGeneralGuide}
          </p>
          <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: previewTheme(selected.theme).bg }}>
            <SeatMap
              tables={layouts[selected.id] ?? []}
              theme={previewTheme(selected.theme)}
              compact
              showLegend={false}
            />
          </div>
        </div>
      ) : customActive ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {orderedVenues(venues.filter((v) => !v.isCustom && v.layout === "round")).map((venue) => (
            <button
              key={venue.id}
              type="button"
              onClick={() => setCustomTheme(venue.theme)}
              className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
              style={{
                borderColor:
                  JSON.stringify(venue.theme) === JSON.stringify(customTheme) ? "#C9A227" : "#C9A22744",
                boxShadow:
                  JSON.stringify(venue.theme) === JSON.stringify(customTheme)
                    ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                    : undefined,
              }}
            >
              <div className="p-3" style={{ background: previewTheme(venue.theme).bg }}>
                <SeatMap
                  tables={customPreview}
                  theme={previewTheme(venue.theme)}
                  compact
                  showLegend={false}
                />
              </div>
              <span className="block p-4">
                <span className="block font-serif text-2xl font-semibold">
                  <SansDigits text={venueName(venue, lang)} />
                </span>
                <span className="mt-1 block text-sm font-semibold" style={{ color: "#8A6D1B" }}>
                  {themeLine(venue)}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          {shape === "cinema" && (
            <p className="mt-4 text-sm opacity-70">{dict.themeCinemaFixed}</p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {orderedVenues(venues.filter((venue) => !venue.isCustom && venue.layout === shape)).map((venue) => (
              <button
                key={venue.id}
                type="button"
                onClick={() => pickVenue(venue)}
                className="card-hover overflow-hidden rounded-2xl border bg-white text-start shadow-sm"
                style={{
                  borderColor:
                    venue.id === venueId ? "#C9A227" : "#C9A22744",
                  boxShadow:
                    venue.id === venueId
                      ? "0 0 0 2px #C9A22755, 0 12px 30px -12px rgba(59,42,30,.35)"
                      : undefined,
                }}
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
