/**
 * Guest journey by combination — pure leaf (client-safe), slice E.
 *
 * Persona-true combinations (Shady 2026-12-14): every capability is an
 * independent opt-in and an OFF feature leaves no ghost step — not a
 * greyed section, not a progress segment for a frame the guest will
 * never see, not copy promising a pick that does not exist. This leaf
 * is the one place that turns the event's DATA (venue, tables, meals,
 * door) into the guest's frames and offers, so the invitation, the
 * hall step, the confirm step and the card can never disagree about
 * which combination they are in. Capability branches on data, never
 * on the type label; only vocabulary follows the persona (the simple
 * confirmation shape, persona-defaults.ts).
 */
import { isHallViewOnly, isSimpleConfirmation } from "./persona-defaults";

export interface GuestJourneyInput {
  eventType: string | null | undefined;
  venueId: string | null | undefined;
  /** Real fanned-out tables. Zero + venue = hall view only. */
  tableCount: number;
  mealCount: number;
  doorMode: string | null | undefined;
  /** The guest already has a chosen seat (assigned / held / booked):
   *  the hall moment then looks FROM that seat, not at the room. */
  hasChosenSeat?: boolean;
}

export type GuestFrame = "invite" | "hall" | "confirm" | "card";
export type HallMomentMode = "view" | "preview-pick" | "from-seat";
export type GuestCta = "see-hall" | "choose-seat" | "confirm-attendance" | "confirm-seat";
export type CardKind = "qr" | "name-list" | "simple";

export interface GuestJourney {
  hasHall: boolean;
  hallViewOnly: boolean;
  hasSeating: boolean;
  hasMeals: boolean;
  simpleConfirmation: boolean;
  /** The frames this guest will actually walk — the progress bar's
   *  segments. No hall = no hall segment (3 frames, not 4 with a
   *  ghost). */
  frames: GuestFrame[];
  /** The invitation's hall moment (2D twin preview → tap for 3D):
   *  shown whenever the event HAS a hall, in the mode the data
   *  dictates. Null = no hall, no moment, no dead button. */
  hallMoment: HallMomentMode | null;
  cta: GuestCta;
  /** Meal choice exists only when meals do; confirm never gates on
   *  a meal the host never offered. */
  mealChoice: boolean;
  card: CardKind;
  /** After confirming: seating guests find their table; hall-view
   *  guests may look at the hall again; no-hall guests get neither
   *  offer (nothing to revisit). */
  cardHallOffer: "find-my-table" | "see-hall-again" | null;
}

export function deriveGuestJourney(input: GuestJourneyInput): GuestJourney {
  const hasHall = input.venueId != null;
  const hallViewOnly = isHallViewOnly({
    venueId: input.venueId,
    tableCount: input.tableCount,
  });
  const hasSeating = hasHall && input.tableCount > 0;
  const hasMeals = input.mealCount > 0;
  const simpleConfirmation = isSimpleConfirmation({
    eventType: input.eventType,
    doorMode: input.doorMode,
    hasSeating,
    mealCount: input.mealCount,
  });
  const frames: GuestFrame[] = hasHall
    ? ["invite", "hall", "confirm", "card"]
    : ["invite", "confirm", "card"];
  const hallMoment: HallMomentMode | null = !hasHall
    ? null
    : input.hasChosenSeat
      ? "from-seat"
      : hallViewOnly
        ? "view"
        : "preview-pick";
  const cta: GuestCta = hallViewOnly
    ? "see-hall"
    : hasSeating
      ? input.hasChosenSeat
        ? "confirm-seat"
        : "choose-seat"
      : "confirm-attendance";
  return {
    hasHall,
    hallViewOnly,
    hasSeating,
    hasMeals,
    simpleConfirmation,
    frames,
    hallMoment,
    cta,
    mealChoice: hasMeals,
    card: simpleConfirmation
      ? "simple"
      : input.doorMode === "name-list"
        ? "name-list"
        : "qr",
    cardHallOffer: hasSeating
      ? "find-my-table"
      : hallViewOnly
        ? "see-hall-again"
        : null,
  };
}

/** Which frame a flow step sits on, within THIS guest's frames.
 *  Change flows ride their base frame; waiting is the hall frame
 *  when there is one, else the invitation; declined is the start. */
export function frameIndexForStep(
  frames: GuestFrame[],
  step: string,
): number {
  const base: Record<string, GuestFrame> = {
    invite: "invite",
    declined: "invite",
    waiting: "hall",
    map: "hall",
    "change-map": "hall",
    confirm: "confirm",
    "change-confirm": "confirm",
    "change-meal": "confirm",
    card: "card",
  };
  const frame = base[step] ?? "invite";
  const idx = frames.indexOf(frame);
  return idx >= 0 ? idx : 0;
}
