"use client";

/**
 * Step 2b (custom only) — "Check the map" (Wave 6 P2 split of
 * NewEventForm.tsx): photo + map side by side, what was understood,
 * the structured form, and the correction editor. Nothing is saved
 * yet. Moved verbatim; no copy, class, or behaviour change.
 */
import Image from "next/image";
import dynamic from "next/dynamic";
import { SeatMap } from "@/components/SeatMap";
import { ErrorNotice } from "@/components/ui";
import { LoadingRegion, Skeleton } from "@/components/shared/loading";
import { useLang } from "@/components/LanguageProvider";
// S-20: same lazy boundary as SettingsForm — the editor is only
// needed when the host taps "adjust map" on the review step. It
// shared the settings first-load chunk (4050, ~2.9 kB gzip); lazy
// here too, so neither route pays for it up front.
function VenueEditorLoading() {
  const { dict } = useLang();
  return (
    <LoadingRegion label={dict.nightBeingSet} className="mt-4">
      <Skeleton className="h-64 w-full rounded-2xl" />
    </LoadingRegion>
  );
}
const CustomVenueEditor = dynamic(
  () => import("@/components/CustomVenueEditor"),
  { loading: VenueEditorLoading },
);
/** Warm the editor chunk before the tap (hover / focus / touch). */
function preloadVenueEditor(): void {
  void import("@/components/CustomVenueEditor");
}
import { featuresForLayout } from "@/lib/shared/layout-generation";
import { formatSeatCount, formatTableCount, guestNoun, seatNoun, translateKnownMessage } from "@/lib/i18n-client";
import type { HallFeature } from "@/lib/types";
import { isDataPhoto } from "@/lib/photo-storage";
import type { NewEventFormState } from "./useNewEventForm";
import { SelectField, StepperField } from "./formFields";
import AssumptionChips from "./AssumptionChips";
import { useState } from "react";
import PhotoTwinCompare from "@/components/hall-twin/PhotoTwinCompare";

export default function StepReview({ form }: { form: NewEventFormState }) {
  const {
    dict,
    lang,
    setStep,
    parsed,
    setParsed,
    description,
    customPhoto,
    customVenueName,
    customPreview,
    previewTheme,
    customTheme,
    customSeats,
    customLayout,
    setCustomLayout,
    customNotes,
    danceFloorFix,
    applyDanceFloorFix,
    finishMapEdit,
    vision,
    spec,
    changeSpec,
    specError,
    error,
    setError,
    editingMap,
    setEditingMap,
    dark,
    // Step 9 (item 8): a seating-off template fill — the review's
    // twin map and seat/table counts show tables the event will
    // not have.
    seatingOff,
  } = form;
  // v2.23 tokens: panels + borders take the custom hall's preview
  // theme, never the hardcoded #C9A227.
  const pageTheme = previewTheme(customTheme);
  // v2.28: the new-shape labels come from the dictionary
  // (editorFormSquareTables / editorFormOvalTables …).
  // v2.28: the dance floor survives only in a 2-column hall — the
  // columns count GRID tables (round + square + oval), not rounds
  // alone, or a mixed hall would claim a floor the map does not draw.
  const gridTables =
    spec.roundTables + (spec.squareTables ?? 0) + (spec.ovalTables ?? 0);
  // The preview shows the features the finished map draws — the
  // same list creation persists (featuresForLayout: the dance floor
  // follows the tables, the rest follows the spec), so the preview
  // and the live map can never disagree. Without this the map fell
  // back to the defaults and showed a dance floor the host had
  // turned off — and a screen / auction area the host had asked for
  // never appeared at all.
  const [twinConfirmed, setTwinConfirmed] = useState(false);
  const previewFeatures: HallFeature[] = customLayout
    ? featuresForLayout(spec, customLayout)
    : [];
  return (
    <section className="mt-8 space-y-4" aria-label={dict.checkMapTitle}>
      <p>
        <button type="button" onClick={() => setStep("describe")} className="text-sm underline">
          <span aria-hidden="true" className="inline-block rtl:-scale-x-100">←</span> {dict.customVenueTitle}
        </button>
      </p>
      {parsed && description.trim() && (
        <p className="text-sm opacity-80">
          {dict.youSaid} <span className="font-semibold">{description.trim()}</span>
        </p>
      )}
      {customPhoto && (
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl">
          <Image
            src={customPhoto}
            alt={customVenueName || dict.customVenueCard}
            width={800}
            height={500}
            loading="lazy"
            unoptimized={isDataPhoto(customPhoto)}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="photo-scrim absolute inset-0" aria-hidden />
          <p className="absolute bottom-3 start-3 rounded-full bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
            {dict.thePlace}
          </p>
        </div>
      )}
      {/* Step 9 (item 8): no twin while seating is off — the event
          is born with zero tables. The map editor below stays: it
          defines the hall seating-off preserves, for the day
          seating is turned back on. */}
      {!seatingOff && (
        <div className="rounded-3xl shadow-xl">
          {/* 3D Option 1: the host previews the same 3D the guest
              will see (view-only — assigning stays 2D by design).
              The dashboard already wires viewOnly3D (HallMapSection);
              this is the review-screen half, so the host approves
              the twin in 3D before the event exists. */}
          {customPhoto ? (
            <PhotoTwinCompare
              photo={customPhoto}
              photoAlt={customVenueName || dict.customVenueCard}
              confirmed={twinConfirmed}
              onConfirm={() => setTwinConfirmed(true)}
              onAdjust={() => { setTwinConfirmed(false); setEditingMap(true); }}
            >
              <SeatMap tables={customPreview} theme={previewTheme(customTheme)} features={previewFeatures} viewOnly3D />
            </PhotoTwinCompare>
          ) : (
            <SeatMap tables={customPreview} theme={previewTheme(customTheme)} features={previewFeatures} viewOnly3D />
          )}
        </div>
      )}
      {seatingOff ? (
        <p className="text-center text-sm font-semibold">{dict.seatingOffWhat}</p>
      ) : (
        <p className="text-center text-sm font-semibold">
          {formatSeatCount(customSeats, lang)}
          {" · "}
          {formatTableCount(customLayout?.length ?? 0, lang)}
        </p>
      )}
      {customNotes.map((note) => (
        <p key={note} className="text-center text-sm opacity-70">
          {translateKnownMessage(note, dict)}
        </p>
      ))}
      {/* NIT-3 (§2c): the generator computed a one-tap remedy for
          the missing dance floor — offer it here, where the "No
          dance floor fits" note already sits. The button IS the
          suggestion (the numbers are the computed ones: the
          resulting table count for a clearing, 8 rounds for a
          reduction). It shows iff danceFloorFix is non-null;
          applying it re-lays the hall through the existing gate,
          and the suggestion disappears once the floor fits. */}
      {danceFloorFix && customLayout && (
        <div className="text-center">
          <button
            type="button"
            onClick={applyDanceFloorFix}
            className="pill-action rounded-full border px-5 py-2.5 text-sm font-semibold"
            style={{ borderColor: `${pageTheme.gold}88` }}
          >
            {danceFloorFix.action === "reserve-centre-clearing"
              ? dict.danceFloorFixClear.replace("{count}", String(danceFloorFix.roundTables))
              : dict.danceFloorFixReduce.replace("{count}", String(danceFloorFix.roundTables))}
          </button>
        </div>
      )}
      {parsed && parsed.guestCount !== null && parsed.guestCount > customSeats && (
        <p className="text-center text-sm opacity-70">
          {dict.guestCountNote
            .replace("{count}", String(parsed.guestCount))
            .replace("{guestWord}", guestNoun(parsed.guestCount, lang))
            .replace("{seats}", String(customSeats))
            .replace("{seatWord}", seatNoun(customSeats, lang))}
        </p>
      )}
      {vision && (
        // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
        <div className="rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
          <h2 className="font-serif text-xl font-semibold">{dict.visionTitle}</h2>
          <p className="mt-2 text-sm font-semibold">
            {dict.visionTablesFound.replace("{count}", String(vision.sources.length))}
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {vision.sources.map((src) => (
              <li
                key={src.label}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/5 p-3"
                style={
                  src.confidence !== "clear"
                    ? { border: `2px solid ${pageTheme.gold}`, borderRadius: "0.75rem" }
                    : undefined
                }
              >
                <span>
                  <strong dir="ltr">{src.label}</strong> — {dict.visionFromPhoto}
                  {src.note ? <span className="opacity-70"> · {src.note}</span> : null}
                </span>
                <span className={src.confidence === "clear" ? "font-semibold" : "font-bold"}>
                  {src.confidence === "clear"
                    ? dict.visionConfidenceClear
                    : src.confidence === "partial"
                      ? dict.visionConfidencePartial
                      : dict.visionConfidenceGuessed}
                </span>
              </li>
            ))}
          </ul>
          {vision.sources.some((x) => x.confidence !== "clear") && (
            <p className="mt-3 text-sm font-semibold">{dict.visionCheckTable}</p>
          )}
          {vision.couldNotShow.length > 0 && (
            <div className="mt-3">
              <p className="text-sm font-semibold">{dict.visionCouldNotShow}</p>
              <ul className="mt-1 list-disc space-y-1 ps-5 text-sm opacity-80">
                {vision.couldNotShow.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {vision.peopleVisible && (
            <p className="mt-3 text-sm font-semibold">{dict.visionPeople}</p>
          )}
          {vision.warnings
            .filter((w) => !w.startsWith("The photo could not show:"))
            .filter((w) => !vision.sources.some((x) => w.startsWith(x.label)))
            .map((w) => (
              <p key={w} className="mt-2 text-sm opacity-80">{w}</p>
            ))}
        </div>
      )}
      {parsed && parsed.contradictions.length > 0 && (
        <p className="rounded-xl border p-3 text-center text-sm font-semibold" style={{ borderColor: `${pageTheme.gold}66` }}>
          {dict.contradictionFlag}
        </p>
      )}
      {parsed && parsed.unsupported.length > 0 && (
        <p className="rounded-xl border p-3 text-center text-sm font-semibold" style={{ borderColor: `${pageTheme.gold}66` }}>
          {dict.unsupportedFlag}
        </p>
      )}
      {parsed?.capacityNote && parsed.guestCount !== null && parsed.guestCount <= customSeats && (
        <p className="text-center text-sm opacity-70">
          {dict.guestCountNote
            .replace("{count}", String(parsed.guestCount))
            .replace("{guestWord}", guestNoun(parsed.guestCount, lang))
            .replace("{seats}", String(customSeats))
            .replace("{seatWord}", seatNoun(customSeats, lang))}
        </p>
      )}
      {/* v2.24: the stage only "stays at the far end" when it did
          not move — a stage on the left/right IS drawn there (see
          stageFeatureFor), so the line must not claim otherwise. */}
      {parsed?.stageMentioned &&
        (!spec.stagePosition ||
          spec.stagePosition === "front" ||
          spec.stagePosition === "back") && (
          <p className="text-center text-sm opacity-70">{dict.stageFixed}</p>
        )}
      {/* What we understood — each field marked understood or
          assumed; anything unused shown, never silently dropped. */}
      {parsed && (
        // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
        <div className="rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
          <AssumptionChips
            parsed={parsed}
            spec={spec}
            dict={dict}
            gold={pageTheme.gold}
            dark={dark}
            onPatch={(field, patch) => {
              changeSpec(patch);
              setParsed((prev) =>
                prev
                  ? { ...prev, understood: { ...prev.understood, [field]: true } }
                  : prev,
              );
            }}
          />
          {parsed.unparsed && (
            <p className="mt-3 text-sm opacity-70">
              {dict.notUsedPart} {parsed.unparsed}
            </p>
          )}
          {!parsed.understood.roundTables &&
            !parsed.understood.longTables &&
            !parsed.understood.seatsPerRound && (
              <p className="mt-3 text-sm opacity-70">{dict.couldNotRead}</p>
            )}
          {/* v2.5 (B): defaults are never silent — when anything
              was assumed, the screen says so plainly and asks the
              host to check the form below before continuing. */}
          {(Object.values(parsed.understood) as boolean[]).some((u) => !u) && (
            <p className="mt-3 rounded-xl border p-3 text-sm font-semibold" style={{ borderColor: `${pageTheme.gold}66` }}>
              {dict.assumedCheck}
            </p>
          )}
        </div>
      )}
      {/* The structured form — always present, fully editable;
          every change re-draws the map instantly. */}
      {/* F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
          The selects keep the page's ink, not the venue's — they
          are white fields (see StepDescribe's fieldInk). */}
      <div className="rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <StepperField
            accent={pageTheme.gold}
            label={dict.layoutRound}
            value={spec.roundTables}
            min={0}
            max={30}
            onChange={(v) => changeSpec({ roundTables: v })}
          />
          <SelectField
            accent={pageTheme.gold}
            label={dict.seatsPerRound}
            value={spec.seatsPerRound}
            options={[6, 8, 10, 12]}
            onChange={(v) => changeSpec({ seatsPerRound: v })}
            dark={dark}
          />
          <StepperField
            accent={pageTheme.gold}
            label={dict.longTablesLabel}
            value={spec.longTables}
            min={0}
            max={8}
            onChange={(v) => changeSpec({ longTables: v })}
          />
          <SelectField
            accent={pageTheme.gold}
            label={dict.seatsPerLong}
            value={spec.seatsPerLong}
            options={[8, 10, 12, 14, 16, 18, 20]}
            onChange={(v) => changeSpec({ seatsPerLong: v })}
            dark={dark}
          />
          <StepperField
            accent={pageTheme.gold}
            label={dict.editorFormSquareTables}
            value={spec.squareTables ?? 0}
            min={0}
            max={30}
            onChange={(v) => changeSpec({ squareTables: v })}
          />
          <SelectField
            accent={pageTheme.gold}
            label={dict.editorFormSeatsPerSquare}
            value={spec.seatsPerSquare ?? 8}
            options={[4, 6, 8]}
            onChange={(v) => changeSpec({ seatsPerSquare: v })}
            dark={dark}
          />
          <StepperField
            accent={pageTheme.gold}
            label={dict.editorFormOvalTables}
            value={spec.ovalTables ?? 0}
            min={0}
            max={15}
            onChange={(v) => changeSpec({ ovalTables: v })}
          />
          <SelectField
            accent={pageTheme.gold}
            label={dict.editorFormSeatsPerOval}
            value={spec.seatsPerOval ?? 10}
            options={[6, 8, 10]}
            onChange={(v) => changeSpec({ seatsPerOval: v })}
            dark={dark}
          />
          <StepperField
            accent={pageTheme.gold}
            label={dict.vipTablesLabel}
            value={spec.vipTables}
            min={0}
            max={4}
            onChange={(v) => changeSpec({ vipTables: v })}
          />
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={spec.danceFloor}
              disabled={gridTables > 8}
              onChange={(e) => changeSpec({ danceFloor: e.target.checked })}
            />
            {dict.danceFloor}
          </label>
        </div>
        {gridTables > 8 && (
          <p className="mt-3 text-sm opacity-70">{dict.noDanceFloorNote}</p>
        )}
        {specError && error && (
          <div className="mt-4">
            {/* v2.24 (F34): the notice is translated at render, so a
                language switch after a failed draw re-translates it
                (drawHall stores it in raw English). */}
            <ErrorNotice
              title={translateKnownMessage(error.title, dict)}
              reason={error.reason ? translateKnownMessage(error.reason, dict) : undefined}
              action={error.action ? translateKnownMessage(error.action, dict) : undefined}
              onDismiss={() => setError(null)}
            />
          </div>
        )}
      </div>
      {editingMap && customLayout ? (
        <CustomVenueEditor
          initialTables={customLayout}
          spec={spec}
          theme={previewTheme(customTheme)}
          onDone={finishMapEdit}
          onCancel={() => setEditingMap(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditingMap(true)}
          onMouseEnter={preloadVenueEditor}
          onFocus={preloadVenueEditor}
          onTouchStart={preloadVenueEditor}
          className="w-full rounded-full border px-5 py-3 text-sm font-semibold"
          style={{ borderColor: `${pageTheme.gold}88` }}
        >
          {dict.adjustMap}
        </button>
      )}
      <button
        type="button"
        onClick={() => setStep(2)}
        disabled={!customLayout || specError}
        className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide disabled:opacity-50"
      >
        {dict.looksRight}
      </button>
      {/* A disabled button must say why (v1.2 — P1-4): the map is
          not drawn yet, or the numbers as written cannot be drawn
          (the specific reason is in the notice above). */}
      {(!customLayout || specError) && (
        <p className="mt-2 text-center text-sm opacity-70">
          {specError ? dict.looksRightFixFirst : dict.looksRightDrawFirst}
        </p>
      )}
    </section>
  );
}
