"use client";
/**
 * Create-flow draft persistence wiring (clarity remainder;
 * custom hall + photo, check3 Slice B).
 * Pure draft shape/validation: lib/shared/new-event-draft.
 * Restore must run BEFORE the AI prefill effect in the caller, so
 * an assistant handover (host-typed precedence) wins over an old
 * draft. Saving starts only after the restore check, and only
 * once the form differs from its opening snapshot — untouched
 * defaults (including organizer defaults) never become a draft.
 * The custom-hall photo saves only under its size cap; over the
 * cap (or if storage refuses the full draft) the draft saves
 * without it and flags photoOmitted, so the restored notice asks
 * for the photo again instead of losing it silently. Storage
 * failures never break creation. On-device only, never sent.
 */
import { useEffect, useRef, useState } from "react";
import type { TableSpec, Venue, VenueTheme } from "@/lib/types";
import type { GeneratedLayout } from "@/lib/shared/layout-generation";
import type {
  EventTypeKey,
  MealDraft,
  NewEventStep,
} from "@/lib/shared/new-event-presets";
import { resolveCreationDefaults } from "@/lib/shared/new-event-presets";
import {
  DEFAULT_HALL_SPEC,
  type HallSpec,
  type ParsedVenueDescription,
} from "@/lib/shared/venue-parsing";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import {
  fitDraftPhoto,
  isMeaningfulDraft,
  NEW_EVENT_DRAFT_KEY,
  parseNewEventDraft,
  serializeNewEventDraft,
  type CustomHallDraft,
  type NewEventDraft,
} from "@/lib/shared/new-event-draft";

type CreationDefaults = ReturnType<typeof resolveCreationDefaults>;

/** What the restored notice must say: nothing, the plain welcome
 *  back, or welcome back + please re-add the hall photo. */
export type DraftRestoredState = "none" | "restored" | "photo-omitted";

export interface NewEventDraftState {
  venues: Venue[];
  creationDefaults: CreationDefaults;
  defaultCustomTheme: VenueTheme;
  created: unknown;
  name: string; date: string; eventType: EventTypeKey;
  venueId: string; noHall: boolean; meals: MealDraft[];
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  seatingOff: boolean; handDesignId: WeddingDesignId | null;
  inviteText: string; touched: ReadonlySet<string>;
  customActive: boolean; description: string;
  customVenueName: string; customPhoto: string | null;
  parsed: ParsedVenueDescription | null; spec: HallSpec;
  customLayout: TableSpec[] | null; customNotes: string[];
  danceFloorFix: GeneratedLayout["danceFloorFix"];
  customTheme: VenueTheme;
  setName: (v: string) => void; setDate: (v: string) => void;
  setEventType: (v: EventTypeKey) => void;
  setVenueId: (v: string) => void; setNoHall: (v: boolean) => void;
  setMeals: (v: MealDraft[]) => void;
  setLinkMode: (v: "private" | "general") => void;
  setPickMode: (v: "instant" | "approval") => void;
  setDoorMode: (v: "qr" | "name-list") => void;
  setSeatingOff: (v: boolean) => void;
  setHandDesignId: (v: WeddingDesignId | null) => void;
  setInviteText: (v: string) => void;
  setTouched: (v: ReadonlySet<string>) => void;
  setStep: (v: NewEventStep) => void;
  setPhoto: (v: string | null) => void;
  setCustomActive: (v: boolean) => void;
  setDescription: (v: string) => void;
  setCustomVenueName: (v: string) => void;
  setCustomPhoto: (v: string | null) => void;
  setParsed: (v: ParsedVenueDescription | null) => void;
  setSpec: (v: HallSpec) => void;
  setCustomLayout: (v: TableSpec[] | null) => void;
  setCustomNotes: (v: string[]) => void;
  setDanceFloorFix: (v: GeneratedLayout["danceFloorFix"]) => void;
  setSpecError: (v: boolean) => void;
  setEditingMap: (v: boolean) => void;
  setCustomTheme: (v: VenueTheme) => void;
}

export function useNewEventDraft(f: NewEventDraftState) {
  const {
    venues, creationDefaults, defaultCustomTheme, created,
    name, date, eventType, venueId, noHall, meals, linkMode,
    pickMode, doorMode, seatingOff, handDesignId, inviteText,
    touched, customActive, description, customVenueName,
    customPhoto, parsed, spec, customLayout, customNotes,
    danceFloorFix, customTheme,
    setName, setDate, setEventType, setVenueId, setNoHall,
    setMeals, setLinkMode, setPickMode, setDoorMode,
    setSeatingOff, setHandDesignId, setInviteText, setTouched,
    setStep, setPhoto, setCustomActive, setDescription,
    setCustomVenueName, setCustomPhoto, setParsed, setSpec,
    setCustomLayout, setCustomNotes, setDanceFloorFix,
    setSpecError, setEditingMap, setCustomTheme,
  } = f;
  const [draftRestored, setDraftRestored] =
    useState<DraftRestoredState>("none");
  // Sticky across re-saves: a photo we could not keep stays asked
  // for until the host re-adds one (or starts over / creates).
  const [photoOmittedSticky, setPhotoOmittedSticky] = useState(false);
  const draftReadyRef = useRef(false);
  const draftBaselineRef = useRef<string | null>(null);

  const customHallNow = (): CustomHallDraft | null =>
    customActive || description !== "" || customVenueName !== "" ||
    customLayout !== null || parsed !== null
      ? {
          active: customActive, description,
          venueName: customVenueName, spec, parsed,
          layout: customLayout, notes: customNotes,
          theme: customTheme, danceFloorFix,
        }
      : null;
  const draftBody = (): Omit<NewEventDraft, "savedAt"> => ({
    name, date, eventType, venueId, noHall, meals, linkMode,
    pickMode, doorMode, seatingOff, handDesignId, inviteText,
    touched: [...touched], customHall: customHallNow(),
    ...fitDraftPhoto(customPhoto),
    ...(customPhoto === null && photoOmittedSticky
      ? { photoOmitted: true }
      : {}),
  });
  const draftSnapshot = () =>
    serializeNewEventDraft({ savedAt: 0, ...draftBody() });

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(NEW_EVENT_DRAFT_KEY);
    } catch {
      raw = null; // storage unavailable: creation still works
    }
    const draft = parseNewEventDraft(raw, Date.now());
    if (draft) {
      setName(draft.name);
      setDate(draft.date);
      setEventType(draft.eventType);
      if (venues.some((v) => v.id === draft.venueId)) {
        setVenueId(draft.venueId);
        // The built-in venue photo lives on the venue row (it
        // uploaded on pick) — re-read it, or the opening default
        // hall's photo would sit beside the restored hall.
        setPhoto(
          venues.find((v) => v.id === draft.venueId)?.photo ?? null,
        );
      }
      setNoHall(draft.noHall);
      setMeals(draft.meals);
      setLinkMode(draft.linkMode);
      setPickMode(draft.pickMode);
      setDoorMode(draft.doorMode);
      setSeatingOff(draft.seatingOff);
      setHandDesignId(draft.handDesignId);
      setInviteText(draft.inviteText);
      setTouched(new Set(draft.touched));
      const hall = draft.customHall;
      if (hall) {
        setCustomActive(hall.active);
        setDescription(hall.description);
        setCustomVenueName(hall.venueName);
        setSpec(hall.spec);
        setParsed(hall.parsed);
        setCustomLayout(hall.layout);
        setCustomNotes(hall.notes);
        setCustomTheme(hall.theme);
        setDanceFloorFix(hall.danceFloorFix);
        setSpecError(false);
        setEditingMap(false);
        // Pick up where they stopped: a drawn hall reopens on its
        // review, an undrawn one on its description.
        if (hall.active) setStep(hall.layout ? "review" : "describe");
      }
      if (draft.customPhoto) setCustomPhoto(draft.customPhoto);
      setPhotoOmittedSticky(draft.photoOmitted === true);
      setDraftRestored(
        draft.photoOmitted ? "photo-omitted" : "restored",
      );
    } else if (raw) {
      try {
        window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
      } catch { /* already unavailable */ }
    }
    draftReadyRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftReadyRef.current || created) return;
    const snap = draftSnapshot();
    if (draftBaselineRef.current === null) {
      draftBaselineRef.current = snap;
      return;
    }
    if (snap === draftBaselineRef.current) return;
    const body = draftBody();
    try {
      if (!isMeaningfulDraft(body)) {
        window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
        return;
      }
      try {
        window.localStorage.setItem(
          NEW_EVENT_DRAFT_KEY,
          serializeNewEventDraft({ ...body, savedAt: Date.now() }),
        );
      } catch {
        // Storage refused the full draft (quota): keep everything
        // else and flag the photo for re-adding — never lose the
        // whole draft, never lose the photo silently.
        if (!body.customPhoto) throw new Error("storage unavailable");
        window.localStorage.setItem(
          NEW_EVENT_DRAFT_KEY,
          serializeNewEventDraft({
            ...body, customPhoto: null, photoOmitted: true,
            savedAt: Date.now(),
          }),
        );
      }
    } catch { /* storage full/blocked: never break creation */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, date, eventType, venueId, noHall, meals, linkMode,
      pickMode, doorMode, seatingOff, handDesignId, inviteText,
      touched, customActive, description, customVenueName,
      customPhoto, parsed, spec, customLayout, customNotes,
      danceFloorFix, customTheme, photoOmittedSticky, created]);
  useEffect(() => {
    if (customPhoto !== null) setPhotoOmittedSticky(false);
  }, [customPhoto]);
  useEffect(() => {
    if (!created) return;
    try {
      window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
    } catch { /* already unavailable */ }
    setDraftRestored("none");
    setPhotoOmittedSticky(false);
  }, [created]);
  /** Start over: forget the saved draft and return every choice —
   *  core, custom hall and photo — to its opening default. The
   *  baseline moves with it, so the reset itself is not re-saved
   *  as a fresh draft. */
  function discardDraft() {
    try {
      window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
    } catch { /* already unavailable */ }
    setName("");
    setDate("");
    setEventType(creationDefaults.eventType);
    setVenueId(creationDefaults.venueId);
    setPhoto(creationDefaults.photo);
    setNoHall(false);
    setMeals(creationDefaults.meals);
    setLinkMode("private");
    setPickMode("instant");
    setDoorMode(creationDefaults.doorMode);
    setSeatingOff(false);
    setHandDesignId(null);
    setInviteText("");
    setTouched(new Set(creationDefaults.touched));
    setCustomActive(false);
    setDescription("");
    setCustomVenueName("");
    setCustomPhoto(null);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
    setCustomLayout(null);
    setCustomNotes([]);
    setDanceFloorFix(null);
    setSpecError(false);
    setEditingMap(false);
    setCustomTheme(defaultCustomTheme);
    setStep(1);
    setDraftRestored("none");
    setPhotoOmittedSticky(false);
    draftBaselineRef.current = serializeNewEventDraft({
      savedAt: 0, name: "", date: "",
      eventType: creationDefaults.eventType,
      venueId: creationDefaults.venueId, noHall: false,
      meals: creationDefaults.meals, linkMode: "private",
      pickMode: "instant", doorMode: creationDefaults.doorMode,
      seatingOff: false, handDesignId: null, inviteText: "",
      touched: [...creationDefaults.touched],
      customHall: null, customPhoto: null, photoOmitted: false,
    });
  }
  return { draftRestored, discardDraft };
}
