"use client";

/**
 * Step 2 — the LOOK (Wave 6 P2 split of NewEventForm.tsx). Built-in
 * flow: one card per venue of the chosen shape. Hall-type flow: the
 * picked hall with its segment notes. Custom flow: the three
 * round-venue looks for the custom hall. Moved verbatim; no copy,
 * class, or behaviour change.
 */
import { SeatMap } from "@/components/SeatMap";
import HallIdentityCard from "@/components/HallIdentityCard";
import { SansDigits } from "@/components/ui";
import { formatSeatCount, formatTableCount } from "@/lib/i18n-client";
import {
  INVITATION_LOOKS,
  hallIdentity,
  invitationLookForTheme,
} from "@/lib/shared/hall-identity";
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
    pickVenue,
    previewTheme,
    dark,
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
  const selectedIdentity = selected
    ? hallIdentity(selected, lang, dark ? "dark" : "light")
    : null;
  // R2-2 (H1): a custom hall's look is a named invitation look,
  // never another hall's name. Same three palettes as before.
  const customLooks = INVITATION_LOOKS.filter((l) =>
    ["ivory", "graphite-and-champagne", "garden-dusk"].includes(l.id),
  );
  return (
    <>
      <p className="mt-8">
        <button
          type="button"
          onClick={() => (customActive ? setStep("review") : setStep(1))}
          className="text-sm underline"
        >
          <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {customActive ? dict.checkMapTitle : dict.backToShape}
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
            borderColor: `${selectedIdentity!.theme.gold}44`,
            background: selectedIdentity!.theme.surface,
            // F-A (v2.24): a themed surface needs its themed ink —
            // in light mode a Gala/Cabaret panel is a dark surface
            // under dark body ink, so the name + tagline vanish.
            color: selectedIdentity!.theme.ink,
          }}
        >
          <p className="font-serif text-2xl font-semibold">
            <SansDigits text={selectedIdentity!.name} />
          </p>
          <p className="mt-1 text-sm opacity-70">{selectedIdentity!.identityLine}</p>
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
            <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: selectedIdentity!.theme.bg }}>
              <SeatMap
                tables={expandTablePreviews(layouts[selected.id] ?? [])}
                theme={selectedIdentity!.theme}
                features={selected.features}
                compact
                showLegend={false}
              />
            </div>
          )}
        </div>
      ) : customActive ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {customLooks.map((look) => {
            const lookTheme = previewTheme(look.theme);
            const active = invitationLookForTheme(customTheme)?.id === look.id;
            return (
              <button
                key={look.id}
                type="button"
                data-invitation-look={look.id}
                onClick={() => setCustomTheme(look.theme)}
                className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
                style={{
                  borderColor: active ? lookTheme.gold : `${lookTheme.gold}44`,
                  background: lookTheme.surface,
                  color: lookTheme.ink,
                  boxShadow: active
                    ? `0 0 0 2px ${lookTheme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                    : undefined,
                }}
                aria-pressed={active}
              >
                {!seatingOff && (
                  <div className="p-3" style={{ background: lookTheme.bg }}>
                    <SeatMap
                      tables={customPreview}
                      theme={lookTheme}
                      features={null}
                      compact
                      showLegend={false}
                    />
                  </div>
                )}
                <span className="block p-4">
                  <span className="block font-serif text-2xl font-semibold">
                    <SansDigits text={lang === "ar" ? look.nameAR : look.nameEN} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {orderedVenues(venues.filter((venue) => !venue.isCustom && !venue.hallType && venue.layout === shape)).map((venue) => (
              <HallIdentityCard
                key={venue.id}
                venue={venue}
                lang={lang}
                mode={dark ? "dark" : "light"}
                capacityLabel={dict.hallCapacity}
                tables={seatingOff ? undefined : (layouts[venue.id] ?? [])}
                features={venue.features}
                selected={venue.id === venueId}
                onSelect={() => pickVenue(venue)}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
