"use client";
/**
 * Create-flow draft persistence wiring (clarity remainder).
 * Pure draft shape/validation: lib/shared/new-event-draft.
 * Restore must run BEFORE the AI prefill effect in the caller, so
 * an assistant handover (host-typed precedence) wins over an old
 * draft. Saving starts only after the restore check, and only
 * once the form differs from its opening snapshot — untouched
 * defaults (including organizer defaults) never become a draft.
 * Storage failures never break creation.
 */
import { useEffect, useRef, useState } from "react";
import type { Venue } from "@/lib/types";
import type {
  EventTypeKey,
  MealDraft,
} from "@/lib/shared/new-event-presets";
import { resolveCreationDefaults } from "@/lib/shared/new-event-presets";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import {
  isMeaningfulDraft,
  NEW_EVENT_DRAFT_KEY,
  parseNewEventDraft,
  serializeNewEventDraft,
} from "@/lib/shared/new-event-draft";

type CreationDefaults = ReturnType<typeof resolveCreationDefaults>;

export interface NewEventDraftState {
  venues: Venue[];
  creationDefaults: CreationDefaults;
  created: unknown;
  name: string; date: string; eventType: EventTypeKey;
  venueId: string; noHall: boolean; meals: MealDraft[];
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  seatingOff: boolean; handDesignId: WeddingDesignId | null;
  inviteText: string; touched: ReadonlySet<string>;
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
  setStep: (v: 1) => void;
}

export function useNewEventDraft(f: NewEventDraftState) {
  const {
    venues, creationDefaults, created, name, date, eventType,
    venueId, noHall, meals, linkMode, pickMode, doorMode,
    seatingOff, handDesignId, inviteText, touched,
    setName, setDate, setEventType, setVenueId, setNoHall,
    setMeals, setLinkMode, setPickMode, setDoorMode,
    setSeatingOff, setHandDesignId, setInviteText, setTouched,
    setStep,
  } = f;
  const [draftRestored, setDraftRestored] = useState(false);
  const draftReadyRef = useRef(false);
  const draftBaselineRef = useRef<string | null>(null);
  const draftSnapshot = () =>
    serializeNewEventDraft({
      savedAt: 0, name, date, eventType, venueId, noHall, meals,
      linkMode, pickMode, doorMode, seatingOff, handDesignId,
      inviteText, touched: [...touched],
    });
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
      setDraftRestored(true);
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
    const body = {
      name, date, eventType, venueId, noHall, meals, linkMode,
      pickMode, doorMode, seatingOff, handDesignId, inviteText,
      touched: [...touched],
    };
    try {
      if (isMeaningfulDraft(body)) {
        window.localStorage.setItem(
          NEW_EVENT_DRAFT_KEY,
          serializeNewEventDraft({ ...body, savedAt: Date.now() }),
        );
      } else {
        window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
      }
    } catch { /* storage full/blocked: never break creation */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, date, eventType, venueId, noHall, meals, linkMode,
      pickMode, doorMode, seatingOff, handDesignId, inviteText,
      touched, created]);
  useEffect(() => {
    if (!created) return;
    try {
      window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
    } catch { /* already unavailable */ }
    setDraftRestored(false);
  }, [created]);
  /** Start over: forget the saved draft and return every core
   *  choice to its opening default. The baseline moves with it, so
   *  the reset itself is not re-saved as a fresh draft. */
  function discardDraft() {
    try {
      window.localStorage.removeItem(NEW_EVENT_DRAFT_KEY);
    } catch { /* already unavailable */ }
    setName("");
    setDate("");
    setEventType(creationDefaults.eventType);
    setVenueId(creationDefaults.venueId);
    setNoHall(false);
    setMeals(creationDefaults.meals);
    setLinkMode("private");
    setPickMode("instant");
    setDoorMode(creationDefaults.doorMode);
    setSeatingOff(false);
    setHandDesignId(null);
    setInviteText("");
    setTouched(new Set(creationDefaults.touched));
    setStep(1);
    setDraftRestored(false);
    draftBaselineRef.current = serializeNewEventDraft({
      savedAt: 0, name: "", date: "",
      eventType: creationDefaults.eventType,
      venueId: creationDefaults.venueId, noHall: false,
      meals: creationDefaults.meals, linkMode: "private",
      pickMode: "instant", doorMode: creationDefaults.doorMode,
      seatingOff: false, handDesignId: null, inviteText: "",
      touched: [...creationDefaults.touched],
    });
  }
  return { draftRestored, discardDraft };
}
