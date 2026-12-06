/**
 * Pure new-event derivations (Wave 6 P2 split of NewEventForm.tsx).
 *
 * These are the exact defaults, orderings, titles and payload
 * builders the form composer used to compute inline. They live here
 * so they are unit-testable without rendering React (the repo has
 * no DOM test setup — see tests/seating-rules-ui.test.ts header)
 * and so the hook and the sections share one definition.
 * No behaviour change: same defaults, same order, same payload.
 */
import { formatSeatCount, type Dict } from "@/lib/i18n-client";
import type { TableSpec } from "@/lib/layout";
import type { Venue, VenueTheme } from "@/lib/types";
import { OFFERED_HALL_TYPES, featuresForLayout } from "@/lib/custom-venue";
import type { HallSpec } from "@/lib/parse-venue";
import { hasArabicScript, hasLatinLetters } from "@/lib/sanitize";

export type NewEventStep = 1 | "describe" | "review" | 2;

export interface NewEventError {
  title: string;
  reason?: string;
  action?: string;
}

export type MealDraft = { en: string; ar: string };

/**
 * v2.6 (P0-5, picker fix): the default hall is the FIRST card the
 * host sees — the Grand Hall (round tables) — not venues[0], which
 * the database returns alphabetically ("Banquet Hall" sorts first).
 * venues[0] made every fresh form a banquet by default.
 */
export function defaultVenueId(venues: Venue[]): string {
  return (
    venues.find((v) => v.id === "grand-hall")?.id ??
    venues.find((v) => v.layout === "round")?.id ??
    venues[0]?.id ??
    ""
  );
}

/** Same default hall as defaultVenueId — its photo, not venues[0]'s. */
export function defaultPhoto(venues: Venue[]): string | null {
  return (
    venues.find((v) => v.id === "grand-hall")?.photo ??
    venues.find((v) => v.layout === "round")?.photo ??
    null
  );
}

export function stepTitleFor(step: NewEventStep, dict: Dict): string {
  return step === 1
    ? dict.pickYourHall
    : step === "describe"
      ? dict.customVenueTitle
      : step === "review"
        ? dict.checkMapTitle
        : dict.chooseTheme;
}

export function stepEyebrowFor(step: NewEventStep, dict: Dict): string {
  return step === 1
    ? dict.pickerStepShape
    : step === "describe"
      ? dict.stepDescribe
      : step === "review"
        ? dict.stepReview
        : dict.pickerStepTheme;
}

// Step 2 lists themes in the product's own order (Grand Hall first,
// the demo look) — not the database's alphabetical order. The four
// hall-type venues follow in the approved picker order (v2.23, F16:
// Gala, Cabaret, Garden, Banquet), so step 2 agrees with step 1.
export const VENUE_ORDER = [
  "grand-hall",
  "metropolitan-ballroom",
  "garden-terrace",
  "gala-hall",
  "cabaret-hall",
  "garden-hall",
  "banquet-hall",
];

export function orderOf(id: string): number {
  const i = VENUE_ORDER.indexOf(id);
  return i === -1 ? VENUE_ORDER.length : i;
}

export function orderedVenues(list: Venue[]): Venue[] {
  return [...list].sort((a, b) => orderOf(a.id) - orderOf(b.id));
}

/**
 * Step 1 picker order for the hall-type cards (v2.23, F16): Gala,
 * Cabaret, Garden, Banquet — the approved order, not the database's
 * alphabetical order (listBuiltInVenues is ORDER BY name, so
 * "Banquet Hall" would sort first). Unknown hall types sort last.
 */
export function orderHallTypeVenues(list: Venue[]): Venue[] {
  const rank = (v: Venue) => {
    const i = (OFFERED_HALL_TYPES as string[]).indexOf(v.hallType ?? "");
    return i === -1 ? OFFERED_HALL_TYPES.length : i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function themeLineFor(venue: Venue, dict: Dict): string {
  return venue.id === "metropolitan-ballroom"
    ? dict.themeLineBlackGold
    : venue.id === "garden-terrace"
      ? dict.themeLineGarden
      : dict.themeLineGrand;
}

/**
 * The creation validation, pure: the same checks the form ran
 * inline, returning the error descriptor instead of setting state.
 * Order matters — name first, then date, then meals, then the
 * custom hall — because the first failure is the one shown.
 */
export function validateInputs(
  input: {
    name: string;
    date: string;
    meals: MealDraft[];
    customActive: boolean;
    customLayout: TableSpec[] | null;
    specError: boolean;
  },
  dict: Dict,
): NewEventError | null {
  if (!input.name.trim()) {
    return {
      title: dict.eventNameRequired,
      reason: dict.nameRequiredWhy,
      action: dict.nameRequired,
    };
  }
  const d = new Date(input.date);
  if (!input.date || Number.isNaN(d.getTime())) {
    return {
      title: dict.dateInvalid,
      reason: dict.dateInvalidWhy,
      action: dict.dateInvalid,
    };
  }
  if (d.getTime() < Date.now()) {
    return {
      title: dict.datePast,
      reason: dict.datePastWhy,
      action: dict.dateInvalid,
    };
  }
  if (input.meals.filter((m) => m.en.trim()).length < 1) {
    return {
      title: dict.errorTitle,
      reason: dict.mealRequired,
      action: dict.errorNext,
    };
  }
  // v2.28 (meal language): each meal name must hold only its own
  // script — Arabic in the English field would show up in the
  // English invitation, and vice versa. Same check as SettingsForm
  // save(); the server enforces it too (mealOptionEnSchema /
  // mealOptionsArSchema), this says so in the host's language first.
  if (input.meals.some((m) => hasArabicScript(m.en.trim()))) {
    return {
      title: dict.errorTitle,
      reason: dict.mealNameEnScript,
      action: dict.errorNext,
    };
  }
  if (input.meals.some((m) => m.ar.trim() !== "" && hasLatinLetters(m.ar.trim()))) {
    return {
      title: dict.errorTitle,
      reason: dict.mealNameArScript,
      action: dict.errorNext,
    };
  }
  if (input.customActive && (!input.customLayout || input.specError)) {
    return {
      title: dict.customDrawFailed,
      reason: dict.customDrawFailedWhy,
      action: dict.customDrawFailedNext,
    };
  }
  return null;
}

/**
 * The POST /api/events body, pure: the same fields the form sent,
 * including the custom-venue branch (venueId undefined + customVenue)
 * and the signed-in saveToAccount flag. The hall name falls back to
 * the "N seats" default when the host left it blank.
 */
export function buildCreateBody(
  input: {
    name: string;
    date: string;
    linkMode: "private" | "general";
    pickMode: "instant" | "approval";
    // Full-team round, Phase 2, door mode — design §1. Optional
    // so older callers keep working: absent reads as 'qr', the safe
    // default (the server defaults the same way). The real create
    // flow always passes it explicitly.
    doorMode?: "qr" | "name-list";
    meals: MealDraft[];
    inviteText: string;
    customActive: boolean;
    customVenueName: string;
    customSeats: number;
    customLayout: TableSpec[] | null;
    customPhoto: string | null;
    customTheme: VenueTheme;
    /** v2.24: the spec the custom hall was drawn from — the creation
     * body carries its features (featuresForLayout), so the live map
     * shows what the host approved. Without it the body carries no
     * features and the server falls back to its layout rule. */
    spec?: HallSpec;
    venueId: string;
    signedIn: boolean;
    saveToAccount: boolean;
    lang: "en" | "ar";
  },
  dict: Dict,
): Record<string, unknown> {
  const mealOptions = input.meals.map((m) => m.en.trim()).filter(Boolean);
  const mealOptionsAr = input.meals.map((m) => m.ar.trim());
  const body: Record<string, unknown> = {
    name: input.name.trim(),
    date: input.date,
    linkMode: input.linkMode,
    pickMode: input.pickMode,
    doorMode: input.doorMode ?? "qr",
    mealOptions,
    mealOptionsAr,
    inviteText: input.inviteText.trim() || undefined,
  };
  if (input.customActive) {
    const hallName =
      input.customVenueName.trim() ||
      dict.customVenueNameDefault.replace(
        "{seatCount}",
        formatSeatCount(input.customSeats, input.lang),
      );
    body.venueId = undefined;
    body.customVenue = {
      name: hallName,
      layout: input.customLayout,
      photo: input.customPhoto,
      theme: input.customTheme,
      // v2.24: the features the live map will draw — from the spec +
      // the FINISHED tables (a map edit that moved a table onto the
      // floor removes it here, exactly as the review preview shows).
      ...(input.spec && input.customLayout
        ? { features: featuresForLayout(input.spec, input.customLayout) }
        : {}),
    };
  } else {
    body.venueId = input.venueId;
  }
  if (input.signedIn && input.saveToAccount) body.saveToAccount = true;
  return body;
}

/** The vision suggestion, when the host read a photo (v2.6 P0-6). */
export interface VisionState {
  sources: { label: string; confidence: "clear" | "partial" | "guessed"; note?: string }[];
  couldNotShow: string[];
  warnings: string[];
  peopleVisible: boolean;
}
