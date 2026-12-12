/**
 * New-event hall actions (row 5, slice 5G): venue/hall picking and
 * the custom-hall draft (draw, spec changes, dance-floor fix, map
 * edit, discard). Extracted verbatim from useNewEventForm as a
 * per-render factory; the hook owns all state and hook order.
 */
import type { Dispatch, SetStateAction } from "react";
import { DRAW_FAILED_NOTICE_EN, translateKnownMessage, type Dict } from "@/lib/i18n-client";
import { parseVenueDescription, DEFAULT_HALL_SPEC, type HallSpec, type ParsedVenueDescription } from "@/lib/shared/venue-parsing";
import { generateLayout, HALL_TYPE_DEFAULTS, type GeneratedLayout, type HallType } from "@/lib/shared/layout-generation";
import type { TableSpec, Venue } from "@/lib/types";
import type { NewEventError, NewEventStep } from "@/lib/shared/new-event-presets";

export interface NewEventHallActionsDeps {
  dict: Dict;
  markTouched: (field: string) => void;
  setNoHall: Dispatch<SetStateAction<boolean>>;
  setVenueId: Dispatch<SetStateAction<string>>;
  setPhoto: Dispatch<SetStateAction<string | null>>;
  setLinkMode: Dispatch<SetStateAction<"private" | "general">>;
  setStep: Dispatch<SetStateAction<NewEventStep>>;
  description: string;
  setParsed: Dispatch<SetStateAction<ParsedVenueDescription | null>>;
  spec: HallSpec;
  setSpec: Dispatch<SetStateAction<HallSpec>>;
  setCustomLayout: Dispatch<SetStateAction<TableSpec[] | null>>;
  setCustomNotes: Dispatch<SetStateAction<string[]>>;
  danceFloorFix: GeneratedLayout["danceFloorFix"];
  setDanceFloorFix: Dispatch<SetStateAction<GeneratedLayout["danceFloorFix"]>>;
  setSpecError: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<NewEventError | null>>;
  setEditingMap: Dispatch<SetStateAction<boolean>>;
  setCustomActive: Dispatch<SetStateAction<boolean>>;
}

export function createNewEventHallActions(deps: NewEventHallActionsDeps) {
  const {
    dict, markTouched, setNoHall, setVenueId, setPhoto, setLinkMode,
    setStep, description, setParsed, spec, setSpec, setCustomLayout,
    setCustomNotes, danceFloorFix, setDanceFloorFix, setSpecError,
    setError, setEditingMap, setCustomActive,
  } = deps;

  function pickVenue(venue: Venue) {
    // A hall pick is a hand choice: it clears "No hall" and marks
    // the hall touched, so a later type re-pick keeps the hall.
    markTouched("hall");
    setNoHall(false);
    setVenueId(venue.id);
    setPhoto(venue.photo);
  }

  // v2.6 (P0-5): picking a hall type applies its segment defaults.
  // The hall-type default is a SUGGESTION, not a hand edit — it
  // uses the raw setter, so the link mode stays refillable by a
  // later type re-pick.
  function pickHall(venue: Venue) {
    pickVenue(venue);
    if (venue.hallType) {
      const defaults = HALL_TYPE_DEFAULTS[venue.hallType as HallType];
      if (defaults) setLinkMode(defaults.linkMode);
    }
    setStep(2);
  }

  function drawHall(fromSpec: HallSpec): boolean {
    try {
      const made = generateLayout(fromSpec);
      setCustomLayout(made.tables);
      setCustomNotes(made.notes);
      setDanceFloorFix(made.danceFloorFix ?? null);
      setSpecError(false);
      return true;
    } catch (err) {
      setSpecError(true);
      // v2.5 (A1): the generator throws the SPECIFIC reason — show
      // it, never the generic "couldn't draw that hall". The one
      // internal failure ("This hall does not fit — …") is a
      // generator bug, not a user error, so it keeps the generic
      // message instead of leaking an internal detail.
      // v2.24 (F34): the notice is stored in RAW English
      // (DRAW_FAILED_NOTICE_EN) and translated AT RENDER by the sites
      // that show it (StepReview / EventDetails / StepDescribe).
      // Translating here froze the language: a host who drew a
      // failing hall in English and then switched to Arabic kept the
      // English notice on screen, because the stored strings never
      // re-translated. The render sites translate through
      // translateKnownMessage, whose table covers the title, the
      // generic why, the action and every refusal reason.
      const thrown = err instanceof Error ? err.message : "";
      const reason = thrown.startsWith("This hall does not fit")
        ? DRAW_FAILED_NOTICE_EN.why
        : thrown
          ? thrown
          : DRAW_FAILED_NOTICE_EN.why;
      setError({
        title: DRAW_FAILED_NOTICE_EN.title,
        reason,
        action: DRAW_FAILED_NOTICE_EN.next,
      });
      return false;
    }
  }

  function onDrawMyHall() {
    setError(null);
    let result: ParsedVenueDescription;
    try {
      result = parseVenueDescription(description);
    } catch {
      setError({
        title: dict.customDrawFailed,
        reason: translateKnownMessage(
          "That description is too long — at most 500 characters.",
          dict,
        ),
        action: dict.customDrawFailedNext,
      });
      return;
    }
    setParsed(result);
    setSpec(result.spec);
    if (drawHall(result.spec)) setStep("review");
  }

  function changeSpec(patch: Partial<HallSpec>) {
    const next = { ...spec, ...patch };
    setSpec(next);
    // Every change re-draws the map instantly; a failing spec keeps
    // the last good map and shows the reason (nothing goes live
    // from here — creation happens on the final form only).
    drawHall(next);
  }

  // NIT-3 (§2c): apply the generator's dance-floor fix as one tap,
  // through the same gate every spec change uses (changeSpec →
  // drawHall → validateCustomLayout), so the re-laid hall is always
  // a hall the gate accepts. The fix's roundTables is the RESULTING
  // grid count:
  //   - reserve-centre-clearing: keep the described count and let
  //     the generator clear the middle column itself — setting the
  //     reduced count AND the clearing would clear twice.
  //   - reduce-round-to-8: the spec field IS roundTables, so the fix
  //     applies verbatim; a mixed hall (squares/ovals on top)
  //     re-lays and the suggestion recomputes from the new layout
  //     instead of promising a floor it cannot deliver.
  // After applying, drawHall recomputes the fix from the new layout:
  // it is null when the floor fits, so the suggestion disappears.
  function applyDanceFloorFix() {
    if (!danceFloorFix) return;
    if (danceFloorFix.action === "reserve-centre-clearing") {
      changeSpec({ danceFloorClearing: true });
    } else {
      changeSpec({ roundTables: danceFloorFix.roundTables });
    }
  }

  // A hand-edited map (CustomVenueEditor → onDone) is no longer the
  // generated one — the spec-level fix offer no longer describes it.
  function finishMapEdit(tables: TableSpec[]) {
    setCustomLayout(tables);
    setDanceFloorFix(null);
    setEditingMap(false);
  }

  function startCustom() {
    markTouched("hall");
    setNoHall(false);
    setCustomActive(true);
    setStep("describe");
  }

  function backToShape() {
    setStep(1);
  }

  function discardCustom() {
    markTouched("hall");
    setNoHall(false);
    setCustomActive(false);
    setCustomLayout(null);
    setDanceFloorFix(null);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
    setStep(1);
  }

  /** "No hall" as a first-class Step-1 choice: invitations +
   * check-in only, no map, no seats. Stays on Step 1 — there is no
   * "look" to pick without a hall (StepLook renders its no-hall
   * note if reached). A later hall pick clears it. */
  function pickNoHall() {
    markTouched("hall");
    setNoHall(true);
    setCustomActive(false);
  }

  return {
    pickVenue,
    pickHall,
    startCustom,
    backToShape,
    discardCustom,
    pickNoHall,
    onDrawMyHall,
    changeSpec,
    applyDanceFloorFix,
    finishMapEdit,
  };
}
