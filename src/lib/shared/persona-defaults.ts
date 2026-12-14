/**
 * Persona-true defaults — pure leaf (client-safe).
 *
 * Shady 2026-12-14 18:42–18:43 EET: everything optional, persona-true
 * defaults, brain on. A wedding couple may want no hall, confirmation
 * only, a simple confirmation message, NO QR — or a hall WITHOUT QR so
 * guests see the hall shape + 3D, or not. Many combinations; each
 * capability (hall view / 3D / seating / meals / QR / music / photos /
 * program) is an independent opt-in.
 *
 * Two kinds of branching, never confused (skill:
 * ~/workspace/custom-skills/persona-true-defaults/SKILL.md):
 * - Capability branches on DATA: venue set + zero tables = hall view
 *   only; venue + tables = seat picking; meal_options [] = no meals;
 *   door_mode = how the door works.
 * - Vocabulary/presentation may branch on the persona label: a wedding
 *   in the confirmation-only shape gets a simple confirmation message,
 *   never a door credential.
 */

export interface SimpleConfirmationInput {
  eventType: string | null | undefined;
  doorMode: string | null | undefined;
  hasSeating: boolean;
  mealCount: number;
}

/**
 * The confirmation-only shape, guest-facing: a wedding with no seat
 * picking, no meals and no QR door. The guest's whole job was to
 * confirm — the card is a simple confirmation message, with no QR,
 * no entry-code hero and no "tell the door your name" instruction.
 * The host can still run a name list internally (door_mode data is
 * unchanged); the guest simply has nothing to show. Any opt-in the
 * couple turns on (seating, meals, QR) leaves this shape at once.
 */
/** Occasions whose real-world shape is invitation + confirmation:
 * guests reply, nothing to show at a door. Vocabulary/presentation
 * branch on this label; capability still branches on the data —
 * any opt-in (seating, meals, QR) leaves the simple shape at once. */
export const CONFIRMATION_OCCASIONS: readonly string[] = [
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
];

export function isConfirmationOccasion(
  eventType: string | null | undefined,
): boolean {
  return eventType != null && CONFIRMATION_OCCASIONS.includes(eventType);
}

export function isSimpleConfirmation(input: SimpleConfirmationInput): boolean {
  return (
    isConfirmationOccasion(input.eventType) &&
    input.doorMode === "name-list" &&
    !input.hasSeating &&
    input.mealCount === 0
  );
}

export interface HallViewOnlyInput {
  venueId: string | null | undefined;
  tableCount: number;
}

/**
 * Hall view without seating: the event HAS a hall (venue set) but
 * zero tables were fanned out (seating off), so guests see the hall
 * shape — twin 2D, 3D on tap — and pick nothing. First-class
 * combination, not a broken seat map: no hold, no shortfall, no
 * seat change, confirmation follows the look.
 */
export function isHallViewOnly(input: HallViewOnlyInput): boolean {
  return input.venueId != null && input.tableCount === 0;
}

/** One named feature combination from the skill's matrix. */
export interface PersonaCombination {
  key: string;
  persona: string;
  hallView: boolean;
  seating: boolean;
  meals: boolean;
  qr: boolean;
  linkMode: "private" | "general";
}

/**
 * The first-class combinations (skill matrix). Each must work
 * end-to-end — setup chips, guest journey, door, counts — and the
 * tests pin this list so a new feature proves it composes instead
 * of becoming a forced bundle.
 */
export const PERSONA_COMBINATIONS: PersonaCombination[] = [
  // Wedding default: confirmation only, simple message, no QR.
  { key: "confirmation-only", persona: "wedding", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  // Wedding/hall/conference showing the hall: shape + 3D, no picking, no QR.
  { key: "hall-view-no-qr", persona: "wedding", hallView: true, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "hall-view-meals-no-qr", persona: "wedding", hallView: true, seating: false, meals: true, qr: false, linkMode: "general" },
  // Flagship annual dinner.
  { key: "full-flagship", persona: "company", hallView: true, seating: true, meals: true, qr: true, linkMode: "private" },
  { key: "seating-no-qr", persona: "wedding", hallView: true, seating: true, meals: false, qr: false, linkMode: "general" },
  { key: "qr-no-seating", persona: "conference", hallView: false, seating: false, meals: false, qr: true, linkMode: "private" },
  { key: "private-link-wedding", persona: "wedding", hallView: false, seating: false, meals: false, qr: false, linkMode: "private" },
  { key: "open-house", persona: "open-house", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  // Occasion doors: same confirmation-only default as the wedding,
  // each its own named starting point (opt-ins stay independent).
  { key: "engagement-confirmation", persona: "engagement", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "katb-kitab-confirmation", persona: "katb-kitab", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "henna-confirmation", persona: "henna", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "birthday-confirmation", persona: "birthday", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "graduation-confirmation", persona: "graduation", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
  { key: "baby-shower-confirmation", persona: "baby-shower", hallView: false, seating: false, meals: false, qr: false, linkMode: "general" },
];
