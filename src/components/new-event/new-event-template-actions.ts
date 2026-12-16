/**
 * New-event template actions (row 5, slice 5G): apply/clear a saved
 * template in place. Extracted verbatim from useNewEventForm as a
 * per-render factory; the hook owns all state and hook order.
 * Applying never moves the wizard (Step 1 integration rule).
 */
import type { Dispatch, SetStateAction } from "react";
import { DEFAULT_HALL_SPEC, type ParsedVenueDescription } from "@/lib/shared/venue-parsing";
import type { TableSpec, Venue, VenueTheme } from "@/lib/types";
import type { TemplateSnapshot } from "@/lib/shared/template-types";
import type { EventTypeKey, MealDraft } from "@/lib/shared/new-event-presets";
import {
  snapshotLayoutMatchesLiveVenue,
  templateSnapshotFill,
  type TemplateFormFill,
} from "@/lib/shared/new-event-derived";

export interface NewEventTemplateActionsDeps {
  venues: Venue[];
  markTouched: (field: string) => void;
  setMealsTouched: (next: MealDraft[]) => void;
  setInviteText: Dispatch<SetStateAction<string>>;
  setLinkModeTouched: (v: "private" | "general") => void;
  setPickModeTouched: (v: "instant" | "approval") => void;
  setDoorModeTouched: (v: "qr" | "name-list") => void;
  setEventType: Dispatch<SetStateAction<EventTypeKey>>;
  setTemplateCarried: Dispatch<SetStateAction<TemplateFormFill["carried"] | null>>;
  setTemplateId: Dispatch<SetStateAction<string | null>>;
  setNoHall: Dispatch<SetStateAction<boolean>>;
  setCustomActive: Dispatch<SetStateAction<boolean>>;
  setCustomLayout: Dispatch<SetStateAction<TableSpec[] | null>>;
  pickVenue: (venue: Venue) => void;
  setCustomVenueName: Dispatch<SetStateAction<string>>;
  setCustomTheme: Dispatch<SetStateAction<VenueTheme>>;
  setCustomPhoto: Dispatch<SetStateAction<string | null>>;
  setParsed: Dispatch<SetStateAction<ParsedVenueDescription | null>>;
  setSpec: Dispatch<SetStateAction<typeof DEFAULT_HALL_SPEC>>;
  setSeatingOff: Dispatch<SetStateAction<boolean>>;
}

export function createNewEventTemplateActions(
  deps: NewEventTemplateActionsDeps,
) {
  const {
    venues, markTouched, setMealsTouched, setInviteText,
    setLinkModeTouched, setPickModeTouched, setDoorModeTouched,
    setEventType, setTemplateCarried, setTemplateId, setNoHall,
    setCustomActive, setCustomLayout, pickVenue, setCustomVenueName,
    setCustomTheme, setCustomPhoto, setParsed, setSpec, setSeatingOff,
  } = deps;

  function applyTemplate(snapshot: TemplateSnapshot, id: string) {
    const fill = templateSnapshotFill(snapshot);
    // A template is a host choice: its fill counts as hand-touched,
    // so a later type re-pick does not overwrite it. The hall pick
    // below (pickVenue / the custom branch) marks "hall" touched.
    setMealsTouched(fill.meals);
    setInviteText(fill.inviteText);
    setLinkModeTouched(fill.linkMode);
    setPickModeTouched(fill.pickMode);
    setDoorModeTouched(fill.doorMode);
    // Step 3 (E P1): highlight the type the template was saved
    // from — before this the flagship stayed highlighted though the
    // settings were the template's. The fill above already counts as
    // hand-touched (see the comment at the top of this function), so
    // a later type re-pick changes the label the host tapped but
    // refills none of the template's settings.
    setEventType(fill.eventType);
    setTemplateCarried(fill.carried);
    setTemplateId(id);
    // Persona-true setup: the template's seating dial lands in
    // visible form state (the seating chip), so the host sees and
    // can flip hall-view-only vs seat picking before creating.
    setSeatingOff(fill.carried.seatingOff === true);
    // Step 6 (integration round, D5): a seating-off template needs
    // NO branch here — the fill keeps the hall (the venue is picked
    // below exactly as a seated template's would be) and the
    // carried seatingOff rides into buildCreateBody, so the new
    // event is born with that venue and zero tables. The picker
    // banner names the seating-off state so the host can see what
    // they got before pressing Create.
    // Step 1 (integration round): applying a template NEVER moves
    // the wizard — one tap fills the form in place and the host
    // stays on step 1, moving forward with the existing step
    // controls. The old setStep jumps (2 / "review") landed the
    // host on StepLook's venue-card grid — the "another templates
    // page" of the live bug report.
    const hall = fill.hall;
    if (hall === null) {
      // Phase 3 (M6): a hall-less template fills "no hall" — the
      // form sends neither venueId nor customVenue (buildCreateBody,
      // noHall), and Step 2 already renders its no-hall branch.
      // The fill counts as hand-touched (like the hall pick below),
      // so a later type re-pick does not overwrite it.
      markTouched("hall");
      setNoHall(true);
      setCustomActive(false);
      setCustomLayout(null);
      return;
    }
    if (hall.kind === "builtin") {
      const venue = venues.find((v) => v.id === hall.venueId);
      // D6 (locked 2026-12-08): a template applies the hall EXACTLY
      // AS SAVED. The live venue row is re-used only when the saved
      // layout matches it — the hall was never reshaped. A reshaped
      // hall, or a venue retired since the template was saved,
      // falls through to the custom copy below, which draws the
      // snapshot layout exactly as saved instead of the stock hall.
      if (venue && snapshotLayoutMatchesLiveVenue(hall.layout, venue)) {
        setCustomActive(false);
        setCustomLayout(null);
        pickVenue(venue);
        return;
      }
    }
    markTouched("hall");
    setNoHall(false);
    setCustomActive(true);
    setCustomVenueName(hall.venueName);
    setCustomLayout(hall.layout);
    setCustomTheme(hall.theme);
    setCustomPhoto(hall.photo);
    setParsed(null);
    setSpec(DEFAULT_HALL_SPEC);
  }

  function clearTemplate() {
    setTemplateId(null);
    setTemplateCarried(null);
  }

  return { applyTemplate, clearTemplate };
}
