/**
 * New-event presets + defaults (feature boundaries row 5, slice 5A;
 * D-5-6/D-5-11): the presets/defaults half of the former
 * components/new-event/newEventDerived.ts (852 lines), moved verbatim
 * to shared and split under the file bar. Pure derivations only —
 * client components import this leaf directly, never through a
 * server barrel (1d lesson). The payload/template-fill half lives in
 * ./new-event-derived.ts.
 *
 * These are the exact defaults, orderings and titles the form
 * composer used to compute inline, unit-testable without rendering
 * React. No behaviour change: same defaults, same order.
 */
import type { Dict } from "@/lib/i18n-client";
import type { Venue } from "@/lib/types";
import { OFFERED_HALL_TYPES } from "@/lib/shared/layout-generation";
import { hallIdentity, type HallLang } from "@/lib/shared/hall-identity";

export type NewEventStep = 1 | "describe" | "review" | 2;

export interface NewEventError {
  title: string;
  reason?: string;
  action?: string;
  /** Server refusal code (ACCOUNT_REQUIRED, DRAFT_LIMIT…) when
   * the create POST named one — the form renders its recovery
   * verb (sign in / open the existing draft), never a dead end. */
  code?: string;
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

/**
 * Phase 3 (M2) — event-type presets (§3.3). A preset is a DEFAULTS
 * object, nothing more: the host picks a type first, the form fills
 * in, and EVERY setting stays editable afterwards — including
 * switching the type itself (re-picking re-fills only the settings
 * the host has not touched by hand; see applyEventTypePreset).
 * Behaviour never branches on the type label: it branches on the
 * data (venue_id NULL = no hall, meal_options [] = no meals).
 *
 * `hall: false` means "no hall" — the event is created with neither
 * venueId nor customVenue. `meals: false` means zero meal options.
 * A field left undefined in a preset means "no suggestion" — the
 * `custom` type suggests nothing at all.
 */
export type EventTypeKey =
  | "annual-dinner"
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower"
  | "standing-reception"
  | "conference"
  | "open-house"
  | "custom";

export interface EventTypePreset {
  hall?: boolean;
  meals?: boolean;
  linkMode?: "private" | "general";
  pickMode?: "instant" | "approval";
  doorMode?: "qr" | "name-list";
}

export const EVENT_TYPE_KEYS: EventTypeKey[] = [
  "annual-dinner",
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
  "standing-reception",
  "conference",
  "open-house",
  "custom",
];

/** The flagship first and pre-selected; the custom type last. */
export const EVENT_TYPE_PRESETS: Record<EventTypeKey, EventTypePreset> = {
  // Today's product, unchanged: hall + seats + 2 meals, private
  // links, QR door, instant picks.
  "annual-dinner": {
    hall: true,
    meals: true,
    linkMode: "private",
    pickMode: "instant",
    doorMode: "qr",
  },
  // Shady 2026-12-13 19:24 + 2026-12-14 18:42 EET (supersedes the
  // QR-door default): wedding guests do NOT book seats and do NOT
  // show a QR by default. Wedding = cinematic invitation +
  // confirmation only, ONE link for all guests, a simple
  // confirmation message, NO QR (name-list data; the guest card is
  // the confirmation, nothing to show — isSimpleConfirmation).
  // Hall view (+3D), seating, meals and QR are the couple's
  // explicit opt-ins (visible chips + dials), never forced, and
  // combine independently (hall view without seating/QR is
  // first-class); hand-touched choices are kept by
  // applyEventTypePreset. Existing events keep their settings.
  wedding: {
    hall: false,
    meals: false,
    linkMode: "general",
    pickMode: "instant",
    doorMode: "name-list",
  },
  // Occasion doors (engagement, katb kitab, henna, birthday,
  // graduation, baby shower): the wedding's confirmation-only
  // shape, persona-true for each — invitation + RSVP on ONE link,
  // no hall/seating/meals/QR forced; hall view (+3D), seating,
  // meals and QR are explicit opt-ins in any combination.
  engagement: {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  "katb-kitab": {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  henna: {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  birthday: {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  graduation: {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  "baby-shower": {
    hall: false, meals: false, linkMode: "general",
    pickMode: "instant", doorMode: "name-list",
  },
  // Invitations + door only: no hall, no meals, spreading link.
  "standing-reception": {
    hall: false,
    meals: false,
    linkMode: "general",
    pickMode: "instant",
    doorMode: "name-list",
  },
  // Open seating: attendance + name badges, private links, QR door.
  conference: {
    hall: false,
    meals: false,
    linkMode: "private",
    pickMode: "instant",
    doorMode: "qr",
  },
  // Community gathering: whoever comes, comes.
  "open-house": {
    hall: false,
    meals: false,
    linkMode: "general",
    pickMode: "instant",
    doorMode: "name-list",
  },
  // No suggestion: every setting stays exactly as the host left it.
  custom: {},
};

/** The two default meals a meals-on preset fills in. */
export const DEFAULT_MEALS: MealDraft[] = [
  { en: "Meat dish", ar: "طبق لحم" },
  { en: "Vegetarian dish", ar: "طبق نباتي" },
];

/**
 * Step 2 (integration round) — the organizer's saved event
 * defaults, as the creation page passes them to the form. Only the
 * three wired fields ride here: language is PARKED (D1 — no
 * per-event language exists, only each visitor's own setting), so
 * defaultLanguage is deliberately absent from this shape and is
 * never read in the creation flow. Meals carry the D2 sentinel:
 * NULL = "no default" (the form keeps its built-in two meals),
 * [] = an explicit "no meals" default.
 */
export interface OrganizerEventDefaults {
  defaultVenueId: string | null;
  defaultMealOptions: string[] | null;
  defaultMealOptionsAr: string[] | null;
  defaultDoorMode: "qr" | "name-list" | null;
}

export interface CreationDefaults {
  venueId: string;
  photo: string | null;
  meals: MealDraft[];
  doorMode: "qr" | "name-list";
  eventType: EventTypeKey;
  /** Fields the defaults filled — they count as touched, so a
   * later type re-pick respects them (defaults > preset). */
  touched: string[];
}

function mealsEqualDefaults(meals: MealDraft[]): boolean {
  return (
    meals.length === DEFAULT_MEALS.length &&
    meals.every(
      (m, i) => m.en === DEFAULT_MEALS[i].en && m.ar === DEFAULT_MEALS[i].ar,
    )
  );
}

/**
 * Step 2 — resolve the form's initial state from the organizer's
 * saved defaults (or today's built-ins when there are none). Pure,
 * so the precedence is unit-testable without rendering: the page
 * resolves the profile server-side and this runs once, at mount,
 * as the useState initializers — there is no late application for
 * a template or a host edit to race against.
 * - Hall: the default id resolves against the built-in venues the
 *   form can render; an unknown / retired id reads as no default
 *   (the retired-built-in fallback in applyTemplate).
 * - Meals: NULL = no default (built-in two meals); [] = explicit
 *   no meals (D2 sentinel); otherwise the saved list.
 * - Door mode: the saved mode, else "qr".
 * - Type label: "custom" when the defaulted values diverge from
 *   the annual-dinner preset — a hall still satisfies the preset's
 *   hall:true whatever the hall is, so only meals or door mode
 *   diverging renames it. The label is behaviour-free.
 */
export function resolveCreationDefaults(
  venues: Venue[],
  defaults: OrganizerEventDefaults | null | undefined,
): CreationDefaults {
  const touched: string[] = [];
  let venueId = defaultVenueId(venues);
  if (defaults?.defaultVenueId) {
    const venue = venues.find((v) => v.id === defaults.defaultVenueId);
    if (venue) {
      venueId = venue.id;
      touched.push("hall");
    }
  }
  let meals: MealDraft[] = [...DEFAULT_MEALS];
  if (
    defaults?.defaultMealOptions !== null &&
    defaults?.defaultMealOptions !== undefined
  ) {
    meals = defaults.defaultMealOptions.map((en, i) => ({
      en,
      ar: defaults.defaultMealOptionsAr?.[i] ?? "",
    }));
    touched.push("meals");
  }
  let doorMode: "qr" | "name-list" = "qr";
  if (defaults?.defaultDoorMode) {
    doorMode = defaults.defaultDoorMode;
    touched.push("doorMode");
  }
  const diverges =
    (defaults?.defaultMealOptions !== null &&
      defaults?.defaultMealOptions !== undefined &&
      !mealsEqualDefaults(meals)) ||
    (defaults?.defaultDoorMode !== null &&
      defaults?.defaultDoorMode !== undefined &&
      defaults.defaultDoorMode !== "qr");
  const photo =
    venues.find((v) => v.id === venueId)?.photo ?? defaultPhoto(venues);
  return {
    venueId,
    photo,
    meals,
    doorMode,
    eventType: diverges ? "custom" : "annual-dinner",
    touched,
  };
}

/** Dictionary keys for a preset's name + one-line description. */
const EVENT_TYPE_DICT_KEYS: Record<
  EventTypeKey,
  { name: keyof Dict; desc: keyof Dict }
> = {
  "annual-dinner": {
    name: "eventTypeAnnualDinner",
    desc: "eventTypeAnnualDinnerDesc",
  },
  wedding: { name: "eventTypeWedding", desc: "eventTypeWeddingDesc" },
  engagement: { name: "eventTypeEngagement", desc: "eventTypeEngagementDesc" },
  "katb-kitab": { name: "eventTypeKatbKitab", desc: "eventTypeKatbKitabDesc" },
  henna: { name: "eventTypeHenna", desc: "eventTypeHennaDesc" },
  birthday: { name: "eventTypeBirthday", desc: "eventTypeBirthdayDesc" },
  graduation: { name: "eventTypeGraduation", desc: "eventTypeGraduationDesc" },
  "baby-shower": { name: "eventTypeBabyShower", desc: "eventTypeBabyShowerDesc" },
  "standing-reception": {
    name: "eventTypeStandingReception",
    desc: "eventTypeStandingReceptionDesc",
  },
  conference: { name: "eventTypeConference", desc: "eventTypeConferenceDesc" },
  "open-house": { name: "eventTypeOpenHouse", desc: "eventTypeOpenHouseDesc" },
  custom: { name: "eventTypeCustom", desc: "eventTypeCustomDesc" },
};

export function eventTypeNameKey(type: EventTypeKey): keyof Dict {
  return EVENT_TYPE_DICT_KEYS[type].name;
}

export function eventTypeDescKey(type: EventTypeKey): keyof Dict {
  return EVENT_TYPE_DICT_KEYS[type].desc;
}

/**
 * What re-picking a type changes, given what the host already
 * touched by hand. Untouched fields take the preset's suggestion;
 * touched fields are NEVER overwritten — a host who picked "No
 * hall" by hand and then switches to "Annual dinner" keeps their
 * no-hall choice (the type suggests, it does not impose). The
 * `custom` preset suggests nothing, so it changes nothing.
 * Pure, so it is unit-testable without rendering the form.
 */
export function applyEventTypePreset(
  type: EventTypeKey,
  touched: ReadonlySet<string>,
  current: {
    noHall: boolean;
    meals: MealDraft[];
    linkMode: "private" | "general";
    pickMode: "instant" | "approval";
    doorMode: "qr" | "name-list";
  },
): {
  noHall: boolean;
  meals: MealDraft[];
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
} {
  const preset = EVENT_TYPE_PRESETS[type];
  const next = { ...current, meals: [...current.meals] };
  if (preset.hall !== undefined && !touched.has("hall")) {
    next.noHall = !preset.hall;
  }
  if (preset.meals !== undefined && !touched.has("meals")) {
    next.meals = preset.meals ? [...DEFAULT_MEALS] : [];
  }
  if (preset.linkMode !== undefined && !touched.has("linkMode")) {
    next.linkMode = preset.linkMode;
  }
  if (preset.pickMode !== undefined && !touched.has("pickMode")) {
    next.pickMode = preset.pickMode;
  }
  if (preset.doorMode !== undefined && !touched.has("doorMode")) {
    next.doorMode = preset.doorMode;
  }
  return next;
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

export function stepEyebrowFor(
  step: NewEventStep,
  dict: Dict,
  customActive = false,
): string {
  // W2-09: the eyebrow number must agree with the stepper position
  // on the path the host is actually on — the look is step 2 on the
  // ready-hall path and step 4 after describe + review, never "2"
  // again after 2a/2b.
  return step === 1
    ? dict.pickerStepShape
    : step === "describe"
      ? dict.stepDescribe
      : step === "review"
        ? dict.stepReview
        : customActive
          ? dict.pickerStepThemeCustom
          : dict.pickerStepTheme;
}

/** W2-09: the steps on the host's actual path. A ready hall never
 *  visits describe/review, so its stepper must not show them as
 *  completed; the custom hall visits all four. */
export function creationStepsFor(customActive: boolean): NewEventStep[] {
  return customActive ? [1, "describe", "review", 2] : [1, 2];
}

export function creationSegmentsFor(
  step: NewEventStep,
  customActive: boolean,
): CreationSegment[] {
  const steps = creationStepsFor(customActive);
  const current = Math.max(0, steps.indexOf(step));
  return steps.map((_, i) =>
    i < current || (i === current && i === steps.length - 1)
      ? "filled"
      : i === current
        ? "half"
        : "empty",
  );
}

/** One segment of the creation stepper: filled / half / empty. */
export type CreationSegment = "filled" | "half" | "empty";

/**
 * Step 7 (integration round, F P5): the creation flow's visual
 * stepper — the guest flow's night-progress 4-segment bar
 * (InviteFlow storySegments) mapped to shape → describe → review
 * → look. Same rule as the guest bar: segments before the current
 * step are filled, the current step is half, later steps are
 * empty; on the last step (look) all four are filled. Details
 * (EventDetails) is not a step — it rides below every step — so
 * it has no segment.
 */
export function creationStepIndex(step: NewEventStep): number {
  return step === 1 ? 0 : step === "describe" ? 1 : step === "review" ? 2 : 3;
}

export function creationSegments(step: NewEventStep): CreationSegment[] {
  const current = creationStepIndex(step);
  return [0, 1, 2, 3].map((i) =>
    i < current || (current === 3 && i === 3)
      ? "filled"
      : i === current
        ? "half"
        : "empty",
  );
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

/** R2-2: the theme line IS the hall's identity line — one line,
 * from the registry, in the reader's language. (It used to map
 * three halls to generic dict lines and every other hall to the
 * Grand line.) Dict kept in the signature for call-site stability. */
export function themeLineFor(venue: Venue, _dict: Dict, lang: HallLang = "en"): string {
  return hallIdentity(venue, lang).identityLine;
}

