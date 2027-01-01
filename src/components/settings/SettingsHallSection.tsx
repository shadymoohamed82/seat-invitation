"use client";

/**
 * Settings hall sections (row 5, slice 5G): seating on/off toggle,
 * venue change / add-a-hall, venue photo, custom hall map editor.
 * Extracted verbatim from SettingsForm, including the S-20 lazy
 * venue-editor boundary (dynamic import + preload on intent); the
 * form owns all state and the actions.
 */
import { useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import Image from "next/image";
import { useLang } from "@/components/LanguageProvider";
import { ErrorNotice, PendingSpinner, Skeleton } from "@/components/ui";
import dynamic from "next/dynamic";
// S-20: the venue editor is only needed when the host taps "adjust
// map", so it loads on demand instead of riding the settings first
// load. Chunk 4050 (editor + photo helpers, ~2.9 kB gzip) used to be
// in the settings + new-event first-load lists; after this it is a
// lazy chunk fetched on tap. The dashboard never carried it (see
// MANIFEST.md chunk attribution) — the dashboard-first-load question
// was moot. The trigger button preloads it on hover/focus/touch so
// the tap itself never waits on the network; the Skeleton below is
// only for a cold tap on a slow connection.
const CustomVenueEditor = dynamic(
  () => import("@/components/CustomVenueEditor"),
  { loading: () => <Skeleton className="mt-4 h-64 w-full" /> },
);
/** Warm the editor chunk before the tap (hover / focus / touch). */
function preloadVenueEditor(): void {
  void import("@/components/CustomVenueEditor");
}
import { tablesToSpec } from "@/lib/shared/layout-generation";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { isDataPhoto } from "@/lib/photo-storage";
import type { Event, TableSpec, TableWithSeats, Venue, VenuePickerOption, VenueTheme } from "@/lib/types";
import { venueName, seatNoun } from "@/lib/i18n-client";
import { PHOTO_ACCEPT } from "@/lib/photo";
import { hostFetch } from "@/lib/host-client";
import LayoutConsequenceSheet from "@/components/hall-twin/LayoutConsequenceSheet";
import type {
  BookedSeatFact, LayoutConsequences,
} from "@/lib/shared/layout-consequences";

export default function SettingsHallSection({
  part = "hall",
  isDemo = false,
  theme,
  event,
  venues,
  venue,
  seatingNow,
  seatingArmedFor,
  seatingBusy,
  bookedSeatCount,
  toggleSeating,
  newVenueId,
  setNewVenueId,
  setVenueChangeArmed,
  venueChangeArmed,
  venueChanging,
  changeVenue,
  photo,
  uploadingPhoto,
  photoFileRef,
  onPhoto,
  removePhoto,
  tables,
  layoutLocked,
  editingMap,
  setEditingMap,
  mapSaving,
  mapSaved,
  mapEditArmed,
  setMapEditArmed,
  saveMap,
}: {
  /** R2-3 §5.3 order: hall early, place/map after questions. */
  part?: "hall" | "place-map";
  /** R2-7: demo hall/seating/layout fixed, disabled with reason. */
  isDemo?: boolean;
  theme: VenueTheme;
  event: Event;
  /** Picker options, id+name only (review defect 1). */
  venues: VenuePickerOption[];
  venue: Venue | undefined;
  seatingNow: boolean;
  seatingArmedFor: boolean | null;
  seatingBusy: boolean;
  bookedSeatCount: number;
  toggleSeating: () => void;
  newVenueId: string;
  setNewVenueId: Dispatch<SetStateAction<string>>;
  setVenueChangeArmed: Dispatch<SetStateAction<boolean>>;
  venueChangeArmed: boolean;
  venueChanging: boolean;
  changeVenue: () => void;
  photo: string | null;
  uploadingPhoto: boolean;
  photoFileRef: RefObject<HTMLInputElement | null>;
  onPhoto: (file: File | undefined) => void;
  removePhoto: () => void;
  tables: TableWithSeats[] | null;
  layoutLocked: boolean;
  editingMap: boolean;
  setEditingMap: Dispatch<SetStateAction<boolean>>;
  mapSaving: boolean;
  mapSaved: boolean;
  mapEditArmed: boolean;
  setMapEditArmed: Dispatch<SetStateAction<boolean>>;
  saveMap: (layout: TableSpec[]) => Promise<{
    previousLayout: TableSpec[] | null;
    released: BookedSeatFact[];
  } | null>;
}) {
  const { dict, lang } = useLang();
  // Wave 4 W4-03: a locked edit previews its consequences first;
  // apply keeps undo facts so one tap restores map + seats.
  const [pendingLayout, setPendingLayout] = useState<TableSpec[] | null>(null);
  const [plan, setPlan] = useState<LayoutConsequences | null>(null);
  const [undoFacts, setUndoFacts] = useState<{
    layout: TableSpec[]; released: BookedSeatFact[];
  } | null>(null);
  const [undone, setUndone] = useState(false);
  // A failed consequence preview or undo says so in place, with a
  // retry of that same step — never a silent fall-through to a
  // save the organizer did not review, never a silent undo.
  const [mapError, setMapError] = useState<
    { kind: "preview"; layout: TableSpec[] } | { kind: "undo" } | null
  >(null);
  async function onEditorDone(layout: TableSpec[]) {
    if (!layoutLocked) { void saveMap(layout); return; }
    try {
      const res = await hostFetch(`/api/events/${event.id}/venue-layout`, event.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout, preview: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.consequences ||
          typeof data.consequences !== "object" ||
          !Array.isArray(data.consequences.released)) {
        throw new Error(`preview failed: ${res.status}`);
      }
      setMapError(null);
      setPendingLayout(layout);
      setPlan(data.consequences as LayoutConsequences);
      setEditingMap(false);
    } catch {
      // The lock exists so the organizer sees who loses their seat
      // BEFORE applying. A preview that could not load must never
      // become the direct save (saveMap sends confirmLocked): the
      // editor stays open with the edit intact, the failure is
      // named, and Try again re-runs only the preview.
      setMapError({ kind: "preview", layout });
    }
  }
  async function applyPending() {
    if (!pendingLayout) return;
    const result = await saveMap(pendingLayout);
    // A failed apply (saveMap already named it) keeps the reviewed
    // plan on screen so Apply can be retried — discarding it would
    // make the organizer redo the edit to learn the same facts.
    if (!result) return;
    setPendingLayout(null);
    setPlan(null);
    if (result.previousLayout) {
      setUndoFacts({ layout: result.previousLayout, released: result.released });
      setUndone(false);
    }
  }
  async function undoEdit() {
    if (!undoFacts) return;
    try {
      const res = await hostFetch(`/api/events/${event.id}/venue-layout`, event.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layout: undoFacts.layout, undoReleased: undoFacts.released,
        }),
      });
      const data = await res.json().catch(() => null) as
        { restored?: unknown } | null;
      if (!res.ok || !Array.isArray(data?.restored)) {
        throw new Error(`undo failed: ${res.status}`);
      }
      setUndoFacts(null);
      setUndone(true);
      setMapError(null);
    } catch {
      // Not undone until the server says so: the undo offer stays,
      // with the failure named beside it.
      setMapError({ kind: "undo" });
    }
  }
  return (
    <>
      {part === "hall" && (<>
        {/* Phase 3 (M5): the seating on/off toggle (Shady's locked
            decision 3). The host turns seating off later — full
            freedom — and the server enforces the refusals: OFF while
            seats are booked is refused (the button is disabled with
            the count while that holds), ON with no hall is refused
            (the button is not offered at all until a hall is added
            below). Two taps, like the venue change. Turning seating
            back on rebuilds the tables and seats from the hall. */}
        <section
          id="settings-seating"
          className="chrome-border mt-10 border-t pt-6"
        >
          <h2 className="chrome-title text-xl">{dict.seatingTitle}</h2>
          <p className="mt-1 text-sm chrome-ink-2">
            {event.venueId === null
              ? dict.seatingNoHall
              : seatingNow
                ? dict.seatingOnWhat
                : dict.seatingOffWhat}
          </p>
          {event.venueId === null ? (
            <p className="mt-3 text-sm font-semibold">{dict.seatingNeedsHall}</p>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleSeating}
                disabled={isDemo || seatingBusy || (seatingNow && bookedSeatCount > 0)}
                aria-busy={seatingBusy}
                className={`mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold ${seatingBusy ? "btn-shimmer" : "disabled:opacity-40"}`}
                style={{
                  borderColor: seatingArmedFor === !seatingNow ? "var(--chrome-danger)" : "var(--chrome-line-strong)",
                  color: seatingArmedFor === !seatingNow ? "var(--chrome-danger)" : undefined,
                }}
              >
                {seatingBusy ? (
                  <span className="inline-flex items-center gap-2">
                    <PendingSpinner />
                    {seatingNow ? dict.seatingTurnOff : dict.seatingTurnOn}
                  </span>
                ) : seatingArmedFor === !seatingNow ? (
                  seatingNow ? dict.seatingTurnOffConfirm : dict.seatingTurnOnConfirm
                ) : seatingNow ? (
                  dict.seatingTurnOff
                ) : (
                  dict.seatingTurnOn
                )}
              </button>
              {/* A disabled button must say why — while seats are
                  booked, seating cannot turn off until the host
                  removes them. */}
              {isDemo && <p className="mt-2 text-sm chrome-ink-2">{dict.demoVenueLocked}</p>}
              {seatingNow && bookedSeatCount > 0 && (
                <p className="mt-2 text-sm chrome-ink-2">
                  {dict.seatingOffRefused
                    .replace("{count}", String(bookedSeatCount))
                    .replace("{seatWord}", seatNoun(bookedSeatCount, lang))}
                </p>
              )}
            </>
          )}
        </section>

        {/* v2.5 (A12): the venue CAN change after creation now —
            Settings used to offer theme only. Booked guests keep
            their seats when the new hall has them; the rest go back
            to picking a seat, and the screen names them.
            Phase 3 (M5): a no-hall event shows this section as ADD
            A HALL instead — attaching a hall later is the same
            changeEventVenue call, and hiding the section outright
            would strand a no-hall event with no way to ever gain
            one. The photo and map sections below still hide without
            a venue (they belong to a venue that does not exist). */}
        <section
          id="settings-venue"
          className="chrome-border mt-10 border-t pt-6"
        >
          <h2 className="chrome-title text-xl">
            {event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle}
          </h2>
          <p className="mt-1 text-sm chrome-ink-2">
            {event.venueId === null ? dict.addHallWhat : dict.venueChangeWarning}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              aria-label={event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle}
              disabled={isDemo}
              value={newVenueId}
              onChange={(e) => {
                setNewVenueId(e.target.value);
                setVenueChangeArmed(false);
              }}
              className="min-w-0 flex-1 rounded-xl border px-3 py-2.5"
              style={{ background: "var(--chrome-surface)", borderColor: "var(--chrome-line-strong)", color: "var(--chrome-ink)" }}
            >
              {event.venueId === null && (
                <option value="">{dict.chooseOption}</option>
              )}
              {/* v2.23: retired halls (cinema rows, Theatre 300)
                  are never offered as a NEW venue — but the event's
                  own venue stays listed, so an existing cinema /
                  theatre event keeps its venue and keeps working. */}
              {venues
                .filter(
                  (v) =>
                    v.id === event.venueId || !RETIRED_VENUE_IDS.includes(v.id),
                )
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {venueName(v, lang)}
                    {v.id === event.venueId ? ` (${dict.currentVenue})` : ""}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={changeVenue}
              disabled={isDemo || venueChanging || !newVenueId || newVenueId === event.venueId}
              aria-busy={venueChanging}
              className={`btn-secondary rounded-full border px-4 py-2.5 text-sm font-semibold ${venueChanging ? "btn-shimmer" : "disabled:opacity-40"}`}
              style={{
                borderColor: venueChangeArmed ? "var(--chrome-danger)" : "var(--chrome-line-strong)",
                color: venueChangeArmed ? "var(--chrome-danger)" : undefined,
              }}
            >
              {venueChanging ? (
                <span className="inline-flex items-center gap-2">
                  <PendingSpinner />
                  {dict.pendingChangingVenue}
                </span>
              ) : venueChangeArmed ? (
                event.venueId === null ? dict.addHallConfirm : dict.venueChangeConfirm
              ) : (
                event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle
              )}
            </button>
          </div>
          {/* v2.23 (F7): a disabled button must say why — while the
              current venue is still selected, the button is off
              because there is nothing to change to yet. */}
          {isDemo && <p className="mt-2 text-sm chrome-ink-2">{dict.demoVenueLocked}</p>}
          {!isDemo && !venueChanging && newVenueId && newVenueId === event.venueId && (
            <p className="mt-2 text-sm chrome-ink-2">{dict.venueChangePickFirst}</p>
          )}
        </section>

      </>)}
      {part === "place-map" && (<>
        {/* The place — the venue photo can be changed here (v2.3,
            §5.2). Stored in the database, so it survives on hosted.
            Phase 3 (M5): hidden without a venue — the photo belongs
            to a venue, and a no-hall event has none. */}
        {venue && (
          <section
            id="settings-place"
            className="chrome-border mt-10 border-t pt-6"
          >
          <h2 className="chrome-title text-xl">{dict.thePlace}</h2>
          <p className="mt-1 text-sm chrome-ink-2">{dict.venuePhotoHint}</p>
          {photo ? (
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={photo}
                alt={venue ? venueName(venue, lang) : ""} // R2-2 H3: alt in the reader language, never raw stored name
                width={192}
                height={128}
                loading="lazy"
                unoptimized={isDataPhoto(photo)}
                className="h-24 w-36 rounded-xl object-cover"
              />
              <button
                type="button"
                onClick={removePhoto}
                className="btn-secondary rounded-full border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}
              >
                {dict.remove}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => photoFileRef.current?.click()}
              disabled={uploadingPhoto}
              aria-busy={uploadingPhoto}
              className={`mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold ${uploadingPhoto ? "btn-shimmer" : "disabled:opacity-50"}`}
              style={{ borderColor: "var(--chrome-line-strong)" }}
            >
              {uploadingPhoto ? (
                <span className="inline-flex items-center gap-2">
                  <PendingSpinner />
                  {dict.pendingUploadingPhoto}
                </span>
              ) : (
                dict.addVenuePhoto
              )}
            </button>
          )}
          <input
            ref={photoFileRef}
            type="file"
            accept={PHOTO_ACCEPT}
            className="hidden"
            onChange={(e) => onPhoto(e.target.files?.[0])}
          />
          </section>
        )}

        {/* Custom hall map (v2.3, §3.3): editable here. v2.5 (A12):
            a booked map is no longer frozen — editing takes a second
            tap (the warning first), and booked guests keep their
            seats when the new map has them. */}
        {venue?.isCustom && tables && (
          <section
            id="settings-map"
            className="chrome-border mt-10 border-t pt-6"
          >
            <h2 className="chrome-title text-xl">{dict.editMap}</h2>
            {mapSaved && (
              <p className="mt-2 text-sm font-semibold">✓ {dict.settingsSaved}</p>
            )}
            {layoutLocked && !editingMap && (
              <p className="mt-2 text-sm chrome-ink-2">{dict.mapLockedEdit}</p>
            )}
            {mapError && (
              <ErrorNotice
                title={dict.errorTitle}
                reason={dict.errorWhy}
                onRetry={() =>
                  void (mapError.kind === "preview"
                    ? onEditorDone(mapError.layout)
                    : undoEdit())
                }
                onDismiss={() => setMapError(null)}
              />
            )}
            {editingMap ? (
              <CustomVenueEditor
                initialTables={tables.map((t) => ({
                  label: t.label,
                  kind: t.kind,
                  x: t.x,
                  y: t.y,
                  vip: t.vip,
                  seats: t.seats.length,
                  // Geometry identity must reach the editor + Reset:
                  // stripping orient/displayName turned a head
                  // table into an anonymous side table on Reset.
                  scale: t.scale,
                  hPct: t.hPct,
                  orient: t.orient,
                  accessible: t.accessible,
                  displayName: t.displayName,
                }))}
                spec={tablesToSpec(
                  tables.map((t) => ({
                    label: t.label,
                    kind: t.kind,
                    x: t.x,
                    y: t.y,
                    vip: t.vip,
                    seats: t.seats.length,
                    scale: t.scale,
                    hPct: t.hPct,
                    orient: t.orient,
                    accessible: t.accessible,
                    displayName: t.displayName,
                  })),
                  venue?.features,
                )}
                theme={theme}
                onDone={(layout) => void onEditorDone(layout)}
                onCancel={() => { setMapError(null); setEditingMap(false); }}
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (layoutLocked && !mapEditArmed) {
                    setMapEditArmed(true);
                    return;
                  }
                  setMapEditArmed(false);
                  setEditingMap(true);
                }}
                onMouseEnter={preloadVenueEditor}
                onFocus={preloadVenueEditor}
                onTouchStart={preloadVenueEditor}
                disabled={mapSaving}
                aria-busy={mapSaving}
                className={`mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold ${mapSaving ? "btn-shimmer" : "disabled:opacity-50"}`}
                style={{
                  borderColor:
                    layoutLocked && mapEditArmed ? "var(--chrome-danger)" : "var(--chrome-line-strong)",
                  color: layoutLocked && mapEditArmed ? "var(--chrome-danger)" : undefined,
                }}
              >
                {mapSaving ? (
                  <span className="inline-flex items-center gap-2">
                    <PendingSpinner />
                    {dict.pendingSavingMap}
                  </span>
                ) : layoutLocked && !mapEditArmed ? (
                  dict.editMap
                ) : (
                  dict.adjustMap
                )}
              </button>
            )}
            {plan && pendingLayout && (
              <LayoutConsequenceSheet
                plan={plan}
                busy={mapSaving}
                onApply={() => void applyPending()}
                onCancel={() => { setPlan(null); setPendingLayout(null); }}
              />
            )}
            {undoFacts && (
              <button
                type="button"
                onClick={() => void undoEdit()}
                className="mt-3 rounded-full border px-5 py-2.5 text-sm font-semibold"
                style={{ borderColor: "var(--chrome-line-strong)" }}
              >
                {dict.consequenceUndo}
              </button>
            )}
            {undone && (
              <p className="mt-2 text-sm font-semibold" role="status">
                ✓ {dict.consequenceUndone}
              </p>
            )}
          </section>
        )}
      </>)}
    </>
  );
}
