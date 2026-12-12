/**
 * New-event AI-assistant bridge bodies (row 5, slice 5G): the
 * one-shot prefill application and the invitation-draft handler
 * registration. Extracted verbatim from useNewEventForm; the
 * useEffect calls themselves stay in the hook (hook order
 * unchanged), these are the plain functions they run.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
  takeAiPanelPrefill,
} from "@/lib/ai-panel-bridge";
import {
  EVENT_TYPE_KEYS,
  type EventTypeKey,
  type MealDraft,
} from "@/lib/shared/new-event-presets";
import type { Venue } from "@/lib/types";

export interface AiPrefillDeps {
  prefillAppliedRef: MutableRefObject<boolean>;
  venues: Venue[];
  markTouched: (field: string) => void;
  setName: Dispatch<SetStateAction<string>>;
  setDate: Dispatch<SetStateAction<string>>;
  setNoHall: Dispatch<SetStateAction<boolean>>;
  setVenueId: Dispatch<SetStateAction<string>>;
  setMealsTouched: (next: MealDraft[]) => void;
  setLinkModeTouched: (v: "private" | "general") => void;
  setDoorModeTouched: (v: "qr" | "name-list") => void;
  setEventType: Dispatch<SetStateAction<EventTypeKey>>;
}

export function applyAiPrefill(deps: AiPrefillDeps): void {
  const {
    prefillAppliedRef, venues, markTouched, setName, setDate,
    setNoHall, setVenueId, setMealsTouched, setLinkModeTouched,
    setDoorModeTouched, setEventType,
  } = deps;
    if (prefillAppliedRef.current) return;
    const prefill = takeAiPanelPrefill();
    if (!prefill) return;
    prefillAppliedRef.current = true;
    if (prefill.name.trim()) setName(prefill.name.trim());
    if (prefill.date) setDate(prefill.date.slice(0, 16));
    if (prefill.noHall) {
      markTouched("hall");
      setNoHall(true);
    } else if (prefill.venueId) {
      const venue = venues.find((v) => v.id === prefill.venueId);
      if (venue) {
        markTouched("hall");
        setNoHall(false);
        setVenueId(venue.id);
      }
    }
    if (prefill.mealOptions) {
      setMealsTouched(
        prefill.mealOptions.map((en, i) => ({
          en,
          ar: prefill.mealOptionsAr?.[i] ?? "",
        })),
      );
    }
    if (prefill.linkMode) setLinkModeTouched(prefill.linkMode);
    if (prefill.doorMode) setDoorModeTouched(prefill.doorMode);
    if (
      prefill.eventType &&
      (EVENT_TYPE_KEYS as string[]).includes(prefill.eventType)
    ) {
      setEventType(prefill.eventType as EventTypeKey);
    }
}

export function registerAiInviteHandlers(
  setInviteText: Dispatch<SetStateAction<string>>,
  setAiApproved: Dispatch<SetStateAction<boolean>>,
): () => void {
    const unregisterApprove = registerAiPanelApproveHandler((kind, text) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      setInviteText(text);
      setAiApproved(true);
      return true;
    });
    const unregisterView = registerAiPanelViewHandler((kind) => {
      if (kind !== "invitation" && kind !== "thank-you") return false;
      const el = document.querySelector<HTMLElement>("#new-invite");
      if (!el) return false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector<HTMLInputElement>("input, textarea")?.focus({ preventScroll: true });
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
}
