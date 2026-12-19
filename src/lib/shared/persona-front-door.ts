/**
 * Persona front door + portfolio leaves — CLIENT-SAFE (pure).
 *
 * Wave 3 Slice 4 (atlas W3-05/W3-06/W3-11, audit T5): the homepage
 * opens with four persona doors instead of the demo invitation
 * pretending to be the whole platform. Each door leads to that
 * persona's template gallery (/templates?persona=…) — hall owners
 * enter through my-halls on the organizer home — and the demo
 * stays below as proof, open as always.
 *
 * The gallery's starter chips are DERIVED from the starter
 * snapshot itself (the templatePreviewRows precedent): a card can
 * never promise a hall, link mode or door mode its starter does
 * not actually carry. When Slice 2's wedding defaults land
 * (hall + one link for all guests + QR, Shady 2026-12-13), the wedding card's chips become
 * that truth with no copy edit here.
 *
 * Wedding truth (Shady 2026-12-14): the wedding starter is
 * confirmation-only — no hall, no meals, one link, NO QR — so its
 * door chip reads as the simple confirmation it is, never a door
 * credential. Hall view/seating/meals/QR stay visible opt-ins.
 *
 * countsReport is the ONE serializer behind the counts-only
 * management report: it takes eventStats (the dashboard's own
 * numbers — one counting source) and returns counts and meal
 * counts ONLY. Shortfall rows (guest names) exist on EventStats
 * and are dropped here by construction; there is no field a name,
 * phone or entry code could ride in.
 */
import type { Dict } from "../i18n-core";
import { isConfirmationOccasion } from "./persona-defaults";

export type PersonaId = "weddings" | "halls" | "conferences" | "companies";

export interface Persona {
  id: PersonaId;
  /** Where the homepage door leads. */
  href: string;
  /** Builtin starter this persona's gallery leads with, if any. */
  starterKey: "wedding" | "conference" | "annual-dinner" | null;
  titleKey: "personaWeddingsTitle" | "personaHallsTitle" | "personaConferencesTitle" | "personaCompaniesTitle";
  whatKey: "personaWeddingsWhat" | "personaHallsWhat" | "personaConferencesWhat" | "personaCompaniesWhat";
}

export const PERSONAS: Persona[] = [
  {
    id: "weddings",
    href: "/templates?persona=weddings",
    starterKey: "wedding",
    titleKey: "personaWeddingsTitle",
    whatKey: "personaWeddingsWhat",
  },
  {
    id: "halls",
    href: "/templates?persona=halls",
    starterKey: null,
    titleKey: "personaHallsTitle",
    whatKey: "personaHallsWhat",
  },
  {
    id: "conferences",
    href: "/templates?persona=conferences",
    starterKey: "conference",
    titleKey: "personaConferencesTitle",
    whatKey: "personaConferencesWhat",
  },
  {
    id: "companies",
    href: "/templates?persona=companies",
    starterKey: "annual-dinner",
    titleKey: "personaCompaniesTitle",
    whatKey: "personaCompaniesWhat",
  },
];

export function isPersonaId(value: string | null | undefined): value is PersonaId {
  return PERSONAS.some((p) => p.id === value);
}

/**
 * Declutter (Shady 2026-12-13): a persona door is its OWN world.
 * The door shows only its starter — never the other personas'
 * templates as soup (the wedding door showed the annual dinner,
 * standing reception and conference; the conference door showed
 * weddings). Other worlds stay reachable through the deliberate
 * all-templates gallery (persona = null) and the quiet switch.
 */
export function personaStarterId(persona: PersonaId): string | null {
  const found = PERSONAS.find((p) => p.id === persona);
  return found?.starterKey ? `builtin-${found.starterKey}` : null;
}

/**
 * Every starter that belongs to a persona's OWN world, lead first.
 * Market journey (2026-12-14): the weddings world is the couple's
 * whole journey — wedding, engagement, katb kitab and henna are
 * one family's occasions, and hiding the last three behind the
 * all-templates gallery made them undiscoverable from their own
 * door (they already mapped back to "weddings" on arrival).
 * Separation still holds: no company/conference/standing starter
 * ever enters the weddings world, and vice versa. Birthday,
 * graduation and baby shower keep no persona door of their own —
 * the templates gallery is their named entry beside the
 * professionals (occasions index deleted simplify1, 2026-12-19).
 */
export function personaStarterIds(persona: PersonaId): string[] {
  if (persona === "weddings") {
    return [
      "builtin-wedding",
      "builtin-engagement",
      "builtin-katb-kitab",
      "builtin-henna",
    ];
  }
  const own = personaStarterId(persona);
  return own ? [own] : [];
}

export function filterStartersForPersona<T extends { id: string }>(
  persona: PersonaId | null,
  starters: readonly T[],
): T[] {
  if (persona === null) return [...starters];
  const own = new Set(personaStarterIds(persona));
  // Lead starter first, then the rest of the world in its named
  // order — never the catalogue's incidental order.
  return personaStarterIds(persona)
    .map((id) => starters.find((t) => t.id === id))
    .filter((t): t is T => t !== undefined && own.has(t.id));
}

/** Which door a starter arrival belongs to (focus survives the tap). */
export function personaForStarterId(id: string | null | undefined): PersonaId | null {
  if (!id) return null;
  if (id === "builtin-standing-reception") return "halls";
  // Couple occasions arrive through the weddings world (focus kept);
  // birthday/graduation/baby-shower have no persona door — the
  // homepage occasions index is their entry, unfocused.
  if (
    id === "builtin-engagement" ||
    id === "builtin-katb-kitab" ||
    id === "builtin-henna"
  )
    return "weddings";
  return PERSONAS.find((p) => personaStarterId(p.id) === id)?.id ?? null;
}

/**
 * One controlled accent per world, from the existing black +
 * champagne-gold system (burgundy is the locked booked-seat /
 * wedding fabric colour) — identity without a second palette.
 * Accents are hairlines/eyebrows only; gold stays the one action.
 */
export const PERSONA_ACCENT: Record<PersonaId, string> = {
  weddings: "#6D1A2D",
  halls: "#C9A227",
  conferences: "#171310",
  companies: "#C9A227",
};

/** The snapshot facts a starter card may claim — nothing else. */
export interface StarterFacts {
  hall: unknown | null;
  mealOptions: string[];
  linkMode: "private" | "general";
  doorMode: "qr" | "name-list";
  /** Persona vocabulary for the door chip (wedding = confirmation). */
  eventType?: string | null;
}

/**
 * Honest chips for a starter card, derived from its snapshot:
 * hall or no hall, meals when present, link mode, door mode.
 * Copy = real defaults, in the current language only.
 */
export function starterChips(facts: StarterFacts, dict: Dict): string[] {
  const chips = [facts.hall ? dict.chipHallReady : dict.chipNoHall];
  if (facts.mealOptions.length > 0) chips.push(dict.chipMealsReady);
  chips.push(
    facts.linkMode === "private" ? dict.chipPrivateLinks : dict.chipGeneralLink,
  );
  chips.push(
    facts.doorMode === "qr"
      ? dict.chipQrDoor
      : isConfirmationOccasion(facts.eventType)
        ? dict.chipConfirmationOnly
        : dict.chipNameListDoor,
  );
  return chips;
}

/** The stats shape countsReport reads (EventStats satisfies it). */
export interface CountsInput {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
  pendingApproval: number;
}

/** Counts-only management report — no names, phones or codes. */
export interface CountsReport {
  invited: number;
  confirmed: number;
  declined: number;
  awaiting: number;
  checkedIn: number;
  pendingApproval: number;
  attendancePct: number;
  meals: Record<string, number>;
}

export function countsReport(stats: CountsInput): CountsReport {
  return {
    invited: stats.invited,
    confirmed: stats.confirmed,
    declined: stats.declined,
    awaiting: stats.pending,
    checkedIn: stats.arrived,
    pendingApproval: stats.pendingApproval,
    attendancePct: stats.attendancePct,
    meals: { ...stats.meals },
  };
}

/** Client labels are short private tags, never sentences. */
export const CLIENT_LABEL_MAX = 60;

/**
 * Normalise a client label: trimmed, empty clears (null), over
 * the cap refuses (null is also the refusal — callers that must
 * distinguish check length first; the API answers 400 there).
 */
export function normalizeClientLabel(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > CLIENT_LABEL_MAX) return null;
  return trimmed;
}
