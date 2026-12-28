"use client";
import { useState } from "react";

/**
 * Step 1 — the SHAPE (Wave 6 P2 split of NewEventForm.tsx). Two
 * cards: round tables, or "My own hall" (custom — describe it, we
 * draw the map), plus the four hall-type cards. Moved verbatim; no
 * copy, class, or behaviour change.
 */
import { deepGold } from "@/components/SeatMap";
import HallIdentityCard from "@/components/HallIdentityCard";
import type { TableWithSeats } from "@/lib/types";
import type { NewEventFormState } from "./useNewEventForm";
import {
  DEFAULT_MEALS,
  EVENT_TYPE_KEYS,
  eventTypeDescKey,
  eventTypeNameKey,
} from "@/lib/shared/new-event-presets";
import DefaultChips from "./DefaultChips";
import { isConfirmationOccasion } from "@/lib/shared/persona-defaults";
import type { DefaultChipKey } from "@/lib/shared/default-chips";

export default function StepShape({
  form,
  layouts,
  focused,
}: {
  form: NewEventFormState;
  /** Declutter: arrived through a persona door — only the chosen
   * kind and the round hall show first; other kinds/halls (other
   * worlds) sit behind quiet deliberate reveals. */
  focused?: boolean;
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
    customActive,
    venueId,
    previewTheme,
    dark,
    discardCustom,
    pickVenue,
    pickHall,
    startCustom,
    setStep,
    // Phase 3 (M2): the type picker + the no-hall choice.
    eventType,
    pickEventType,
    noHall,
    pickNoHall,
    meals,
    setMeals,
    linkMode,
    setLinkMode,
    pickMode,
    setPickMode,
    doorMode,
    setDoorMode,
    separateHalls,
    setSeparateHalls,
    seatingOff,
    setSeatingOff,
  } = form;
  // Step 1 (integration round): a preset tap must VISIBLY change
  // the form. The tap always moved the gold ring — but the settings
  // it fills (link, door, meals, no-hall) live below the fold, so on
  // a phone the tap looked dead. This live summary names the setup
  // the form holds right now, under the grid where the tap lands.
  // It reads live form state, not the preset's wish: a hand edit
  // that kept a setting (the touched guard) shows the kept value.
  // Wave 3 Slice 2 (W3-02): the summary is now visible-default
  // CHIPS the host taps to flip — hall, meals, links, seat picks,
  // door. A default seen and changeable before creating is never
  // silent (the wedding inverse defaults hid here). Live form
  // state, not the preset's wish: a kept hand edit shows as kept.
  function toggleChip(key: DefaultChipKey) {
    if (key === "hall") {
      if (noHall) pickVenue(roundDefault);
      else pickNoHall();
    } else if (key === "seating") {
      // Persona-true: hall view only <-> guests pick their seats,
      // independent of hall/meals/QR (Shady 2026-12-14).
      setSeatingOff(!seatingOff);
    } else if (key === "meals") {
      setMeals(meals.length > 0 ? [] : [...DEFAULT_MEALS]);
    } else if (key === "link") {
      setLinkMode(linkMode === "private" ? "general" : "private");
    } else if (key === "pick") {
      setPickMode(pickMode === "instant" ? "approval" : "instant");
    } else {
      setDoorMode(doorMode === "qr" ? "name-list" : "qr");
    }
  }
  // v2.23 tokens: the cards take their gold + surface from the
  // venue's own preview theme, never the hardcoded #C9A227 — the
  // Metropolitan gold is #D4AF37, and in dark mode the card must be
  // the venue's dark surface, not white/#FAF6EF.
  const roundTheme = previewTheme(roundDefault.theme);
  const [showAllKinds, setShowAllKinds] = useState(false);
  const [showOtherHalls, setShowOtherHalls] = useState(false);
  // No-hall creation (open gap): a wedding/occasion preset already
  // chose no hall, yet Step 1 led with a wall of hall cards the
  // couple had to scroll past. When no-hall is the live choice the
  // hall grid collapses behind one deliberate reveal; picking a
  // hall from there clears no-hall as before.
  const [hallsRevealed, setHallsRevealed] = useState(false);
  const showHallGrid = !noHall || hallsRevealed;
  const visibleKinds =
    focused && !showAllKinds
      ? EVENT_TYPE_KEYS.filter((k) => k === eventType)
      : EVENT_TYPE_KEYS;
  const visibleHallTypes =
    focused && !showOtherHalls ? [] : hallTypeVenues;
  return (
    <>
      {/* Phase 3 (M2): the event type comes FIRST — six presets,
          flagship pre-selected. A preset fills in suggestions; the
          hall cards below stay fully pickable afterwards (a preset
          suggests, it never locks the hall in or out). */}
      <div className="mt-8">
        <p className="eyebrow" style={{ color: roundTheme.gold }}>
          {dict.eventTypeTitle}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {visibleKinds.map((key) => {
            const selected = eventType === key;
            return (
              <button
                key={`type-${key}`}
                type="button"
                onClick={() => pickEventType(key)}
                className="card-hover rounded-2xl border p-4 text-start shadow-sm"
                style={{
                  borderColor: selected
                    ? roundTheme.gold
                    : `${roundTheme.gold}44`,
                  background: roundTheme.surface,
                  color: roundTheme.ink,
                  boxShadow: selected
                    ? `0 0 0 2px ${roundTheme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                    : undefined,
                }}
                aria-label={dict[eventTypeNameKey(key)]}
                aria-pressed={selected}
              >
                <span className="block font-serif text-xl font-semibold">
                  {dict[eventTypeNameKey(key)]}
                </span>
                <span className="mt-1 block text-sm opacity-70">
                  {dict[eventTypeDescKey(key)]}
                </span>
              </button>
            );
          })}
        </div>
        {focused && !showAllKinds && (
          <button
            type="button"
            onClick={() => setShowAllKinds(true)}
            className="mt-3 text-sm font-semibold underline"
          >
            {dict.doorChangeKind}
          </button>
        )}
        <div aria-live="polite">
          <DefaultChips
            dict={dict}
            gold={roundTheme.gold}
            onToggle={toggleChip}
            input={{
              hall: !noHall,
              seatingOff,
              mealCount: meals.length,
              linkMode,
              pickMode,
              doorMode,
              household: eventType === "wedding",
              confirmationOnly: isConfirmationOccasion(eventType),
            }}
          />
        </div>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={separateHalls} className="mt-1"
            onChange={(e) => setSeparateHalls(e.target.checked)} />
          <span><span className="block font-semibold">{dict.sepHallsTitle}</span>
          <span className="block opacity-70">{dict.sepHallsHelp}</span></span>
        </label>
      </div>
{showHallGrid ? (
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {roundDefault && (
          // R2-2: the round card IS the Grand Hall card — one name,
          // its own colours, same card as every picker (it used to
          // be renamed "Round tables" while wearing Grand's twin).
          <HallIdentityCard
            venue={roundDefault}
            lang={lang}
            mode={dark ? "dark" : "light"}
            capacityLabel={dict.hallCapacity}
            tables={layouts[roundDefault.id] ?? []}
            features={roundDefault.features}
            selected={venueId === roundDefault.id && !customActive}
            onSelect={() => {
              // Step 9 (O-2): the card rings the PICKED HALL, not the
              // shape — a garden-terrace pick (round layout, no hall
              // type) left this card ringed as if grand-hall were
              // picked, and a tap on the apparently-selected card
              // switched halls under the host. When the picked hall
              // already IS the round default there is nothing to
              // pick — the tap only advances to the look step.
              if (venueId === roundDefault.id && !customActive) {
                setStep(2);
                return;
              }
              discardCustom();
              pickVenue(roundDefault);
              setStep(2);
            }}
            footer={
              <span className="mt-1 block text-sm opacity-70">{dict.shapeRound}</span>
            }
          />
        )}
        {/* v2.6 (P0-5): the four hall types — each card shows
            its REAL map and one line saying WHO it is for, not
            only what it looks like. Picking one applies its
            segment defaults (gala → private links, banquet →
            host-assigned). */}
        {visibleHallTypes.map((venue) => (
          <HallIdentityCard
            key={venue.id}
            venue={venue}
            lang={lang}
            mode={dark ? "dark" : "light"}
            capacityLabel={dict.hallCapacity}
            tables={layouts[venue.id] ?? []}
            features={venue.features}
            selected={venue.id === venueId && !customActive}
            onSelect={() => {
              discardCustom();
              pickHall(venue);
            }}
          />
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
          {/* Step 7 (integration round, F P5): the bare ✎ glyph is
              gone — the card is a drawn "blank hall" sketch: a
              dashed hall outline holding three dashed round tables
              and a dashed stage bar, in the card's gold. The cue
              below the sketch is the existing copy
              (customVenueLine: "Tell us about your place — we draw
              the map") — no new words. */}
          <div
            className="flex min-h-[120px] items-center justify-center p-3"
            style={{ background: roundTheme.surface, color: roundTheme.ink }}
          >
            <span
              className="flex h-[76px] w-[150px] flex-col justify-between rounded-xl border-2 border-dashed p-2"
              style={{ borderColor: `${roundTheme.gold}88` }}
              aria-hidden
            >
              <span
                className="mx-auto block h-2 w-16 rounded-full border border-dashed"
                style={{ borderColor: `${roundTheme.gold}88` }}
              />
              <span className="flex justify-around">
                <span
                  className="block h-6 w-6 rounded-full border border-dashed"
                  style={{ borderColor: `${roundTheme.gold}88` }}
                />
                <span
                  className="block h-6 w-6 rounded-full border border-dashed"
                  style={{ borderColor: `${roundTheme.gold}88` }}
                />
                <span
                  className="block h-6 w-6 rounded-full border border-dashed"
                  style={{ borderColor: `${roundTheme.gold}88` }}
                />
              </span>
              <span
                className="mx-auto block h-2 w-10 rounded-full border border-dashed"
                style={{ borderColor: `${roundTheme.gold}88` }}
              />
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
        {/* Phase 3 (M2): "No hall" as a first-class Step-1 choice —
            invitations + check-in only, no map, no seats. The empty
            dashed frame is the visual: nothing to draw, by choice.
            Picking it stays on Step 1 (no "look" to pick without a
            hall); a later hall pick clears it. */}
        <button
          key="shape-no-hall"
          type="button"
          onClick={pickNoHall}
          className="card-hover overflow-hidden rounded-2xl border text-start shadow-sm"
          style={{
            borderColor: noHall && !customActive ? roundTheme.gold : `${roundTheme.gold}44`,
            background: roundTheme.surface,
            color: roundTheme.ink,
            boxShadow:
              noHall && !customActive
                ? `0 0 0 2px ${roundTheme.gold}55, 0 12px 30px -12px rgba(59,42,30,.35)`
                : undefined,
          }}
          aria-label={dict.noHall}
          aria-pressed={noHall && !customActive}
        >
          <div
            className="flex min-h-[120px] items-center justify-center p-3"
            style={{ background: roundTheme.surface, color: roundTheme.ink }}
          >
            <span
              className="block h-16 w-28 rounded-xl border-2 border-dashed"
              style={{ borderColor: `${roundTheme.gold}88` }}
              aria-hidden
            />
          </div>
          <span className="block p-4">
            <span className="block font-serif text-2xl font-semibold">
              {dict.noHall}
            </span>
            <span
              className="mt-1 block text-sm font-semibold"
              style={{ color: deepGold(roundTheme) }}
            >
              {dict.noHallLine}
            </span>
          </span>
        </button>
      </div>
      ) : (
        <section
          className="mt-8 rounded-2xl border p-4 shadow-sm"
          style={{ borderColor: roundTheme.gold, background: roundTheme.surface, color: roundTheme.ink }}
          aria-label={dict.noHall}
        >
          <span className="block font-serif text-2xl font-semibold">{dict.noHall}</span>
          <span className="mt-1 block text-sm" style={{ color: deepGold(roundTheme) }}>
            {dict.noHallChosen}
          </span>
          <button
            type="button"
            onClick={() => setHallsRevealed(true)}
            className="mt-3 min-h-11 text-sm font-semibold underline"
          >
            {dict.addHallInstead}
          </button>
        </section>
      )}
      {focused && showHallGrid && !showOtherHalls && hallTypeVenues.length > 0 && (
        <button
          type="button"
          onClick={() => setShowOtherHalls(true)}
          className="mt-4 text-sm font-semibold underline"
        >
          {dict.doorOtherHalls}
        </button>
      )}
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
