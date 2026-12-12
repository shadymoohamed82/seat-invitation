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
import type { HallFeature, TableSpec } from "@/lib/types";
import { LAYOUTS, LEGACY_CINEMA_LAYOUT } from "@/lib/shared/demo-layout";
import type { Venue, VenueTheme } from "@/lib/types";
import type { TemplateSnapshot } from "@/lib/templates";
import { OFFERED_HALL_TYPES, featuresForLayout } from "@/lib/shared/layout-generation";
import type { HallSpec } from "@/lib/shared/venue-parsing";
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
  // Shady's canonical groom case: no hall, no seats, meals on,
  // the link spreads, name-list door.
  wedding: {
    hall: false,
    meals: true,
    linkMode: "general",
    pickMode: "instant",
    doorMode: "name-list",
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

export function stepEyebrowFor(step: NewEventStep, dict: Dict): string {
  return step === 1
    ? dict.pickerStepShape
    : step === "describe"
      ? dict.stepDescribe
      : step === "review"
        ? dict.stepReview
        : dict.pickerStepTheme;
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
  // Phase 3 (M2): meals are OPTIONAL — zero options is a valid
  // choice now (the guest just confirms attendance). The script
  // checks below still run on whatever names the host did enter.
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
    /**
     * Template-carried features (full-team round, Phase 2, template
     * library): a template's snapshot stores the hall's features
     * exactly as saved. When present they win over the spec-derived
     * ones — a template hall must draw exactly as saved, not as the
     * spec would re-derive it. Absent = the spec path, unchanged.
     */
    customFeatures?: HallFeature[] | null;
    /**
     * Template-carried settings (full-team round, Phase 2): the
     * four fields POST /api/events already accepts for a template
     * applied through the picker (see tests/
     * create-route-template-fields.test.ts) plus the two snapshot
     * fields the route accepts for the same reason. Absent =
     * creation defaults — the route decides (F-1 pass-through for
     * generalOpen, null seatCap, autoApproveClean false,
     * approvalExpectation unset, no questions, no theme override).
     * generalOpen must be passed EXPLICITLY when set — omitting it
     * on a general link lets F-1 fill true, which would silently
     * reopen a template that was saved closed.
     */
    seatCap?: number | null;
    generalOpen?: boolean;
    autoApproveClean?: boolean;
    approvalExpectation?: string | null;
    customQuestions?: string[];
    themeOverride?: VenueTheme | null;
    /**
     * Step 6 (integration round, D5): a seating-off template
     * fill — the hall rides as usual (venueId or customVenue) and
     * this flag tells the server to fan out zero tables. Absent /
     * false = today's behaviour (the venue's full layout).
     */
    seatingOff?: boolean;
    /** Direction 3, stage 1: the host approved an AI draft into the
     * invitation field — the server records ai_draft_created. */
    aiApproved?: boolean;
    venueId: string;
    signedIn: boolean;
    saveToAccount: boolean;
    lang: "en" | "ar";
    /**
     * Phase 3 (M2): "No hall" as a first-class choice — when true
     * (and no custom hall is active) the body sends NEITHER
     * venueId NOR customVenue, and the server creates the event
     * with venue_id NULL. False = today's behaviour (venueId, or
     * customVenue when customActive).
     */
    noHall: boolean;
    /**
     * Phase 3 (M2): the preset label the event was created as —
     * stored on the event row, never read by any behaviour branch.
     */
    eventType: EventTypeKey;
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
    eventType: input.eventType,
  };
  if (input.seatCap !== undefined) body.seatCap = input.seatCap;
  if (input.generalOpen !== undefined) body.generalOpen = input.generalOpen;
  if (input.autoApproveClean !== undefined) body.autoApproveClean = input.autoApproveClean;
  if (input.approvalExpectation !== undefined)
    body.approvalExpectation = input.approvalExpectation;
  if (input.customQuestions !== undefined) body.customQuestions = input.customQuestions;
  if (input.themeOverride !== undefined) body.themeOverride = input.themeOverride;
  // Step 6 (D5): only a seating-off template fill sends this — a
  // plain true, never false (absent and false mean the same thing
  // to the server, and the body stays minimal).
  if (input.seatingOff) body.seatingOff = true;
  if (input.aiApproved) body.aiApproved = true;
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
      // A template's saved features win over the spec derivation.
      ...(input.customFeatures
        ? { features: input.customFeatures }
        : input.spec && input.customLayout
          ? { features: featuresForLayout(input.spec, input.customLayout) }
          : {}),
    };
  } else if (input.noHall) {
    // Phase 3 (M2): no hall — send NEITHER venueId NOR customVenue.
    // (body.venueId stays absent; the zod refine accepts zero of
    // the two, and the server creates the event with venue_id NULL.)
  } else {
    body.venueId = input.venueId;
  }
  if (input.signedIn && input.saveToAccount) body.saveToAccount = true;
  return body;
}

/**
 * Step 1 (integration round, D6) — the live venue's layout, the way
 * the booking engine resolves it (layoutTablesForVenue, server
 * side): a stored layoutJson for a generated hall-type venue, the
 * legacy rows for a stored cinema venue, the canonical round layout
 * otherwise. This is the stock hall a template is compared against.
 */
export function liveVenueLayout(venue: Venue): TableSpec[] {
  if (venue.layoutJson) return venue.layoutJson;
  if (venue.layout === "cinema") return LEGACY_CINEMA_LAYOUT;
  return LAYOUTS[venue.layout];
}

/**
 * One table, canonicalised for comparison: the snapshot writer
 * omits `accessible: false` (createTemplateFromEvent — false and
 * absent are the same hall) while the venue row stores it
 * explicitly, and optional fields are absent-or-present on either
 * side. Only a field that is PRESENT and DIFFERENT fails the match.
 */
function canonicalTableSpec(t: TableSpec): Record<string, unknown> {
  const out: Record<string, unknown> = {
    label: t.label,
    kind: t.kind,
    x: t.x,
    y: t.y,
    vip: t.vip,
    seats: t.seats,
  };
  if (t.scale !== undefined) out.scale = t.scale;
  if (t.hPct !== undefined) out.hPct = t.hPct;
  if (t.orient !== undefined) out.orient = t.orient;
  if (t.accessible) out.accessible = true;
  if (t.displayName !== undefined) out.displayName = t.displayName;
  return out;
}

/**
 * Step 1 (integration round, D6): is the snapshot's saved layout
 * the live venue's layout, table for table? True only when the hall
 * was never reshaped — then applyTemplate re-uses the live venue
 * row (the snapshot is byte-equal to the venue it came from, by
 * design in createTemplateFromEvent). False — a moved, added,
 * removed or resized table, a changed seat count — means the host
 * reshaped the hall, and the template must apply the snapshot
 * layout as a custom copy instead of the stock hall. Order-free
 * (sorted by label): a reordered list is the same hall. Any doubt
 * fails toward the snapshot — a false match would silently apply
 * the wrong hall, while a false mismatch only files a twin of the
 * same hall.
 */
export function snapshotLayoutMatchesLiveVenue(
  layout: TableSpec[],
  venue: Venue,
): boolean {
  const live = liveVenueLayout(venue);
  if (layout.length !== live.length) return false;
  const byLabel = (tables: TableSpec[]): TableSpec[] =>
    [...tables].sort((a, b) =>
      a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
    );
  return (
    JSON.stringify(byLabel(layout).map(canonicalTableSpec)) ===
    JSON.stringify(byLabel(live).map(canonicalTableSpec))
  );
}

/**
 * Template library (Variant 2) — what one template snapshot fills
 * into the create form. The fill is a one-time COPY, not a live
 * link: the form submits the snapshot data, not the template id, so
 * deleting the template in another tab mid-flow cannot break a
 * create already in progress. The hall is the twin as saved; only
 * the name and date stay new (they are never in the snapshot).
 *
 * The visible fields (hall, meals, invite text, link/pick/door
 * modes) land in ordinary form state the host can still edit. The
 * invisible carried settings (seat cap, general-open, auto-approve-
 * clean, approval expectation, questions, theme override) ride in
 * `carried` and are passed to buildCreateBody — the create form has
 * no controls for them, so without this they would silently fall
 * back to creation defaults.
 */
export interface TemplateFormFill {
  meals: MealDraft[];
  inviteText: string;
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  /**
   * Step 3 (integration round, E P1): the preset label the template
   * was saved from — the form highlights this type after apply, so
   * the card matches the settings that were filled. "custom" when
   * the snapshot carries no label (saved before Step 3).
   */
  eventType: EventTypeKey;
  /**
   * Phase 3 (M6): null for a hall-less template — the form fills
   * "no hall" (useNewEventForm.applyTemplate) instead of a venue.
   */
  hall:
    | {
        kind: "builtin";
        venueId: string;
        venueName: string;
        /**
         * Step 1 (integration round, D6): the saved layout — a
         * template applies the hall EXACTLY AS SAVED.
         * applyTemplate re-uses the live venue row only when the
         * saved layout matches it (snapshotLayoutMatchesLiveVenue,
         * below); a reshaped hall — or a venue retired since the
         * template was saved — applies the snapshot layout as a
         * custom copy instead of the stock hall.
         */
        layout: TableSpec[];
        theme: VenueTheme;
        photo: string | null;
        features: HallFeature[] | null;
        /**
         * Step 6 (integration round, D5): true when the snapshot's
         * hall was saved with seating turned off — the fill keeps
         * the venue (builtin id or custom draft) and the carried
         * seatingOff below tells the server to fan out zero tables.
         */
        seatingOff: boolean;
      }
    | {
        kind: "custom";
        venueName: string;
        layout: TableSpec[];
        theme: VenueTheme;
        photo: string | null;
        features: HallFeature[] | null;
        /** Step 6 (D5): same marker as the builtin variant above. */
        seatingOff: boolean;
      }
    | null;
  carried: {
    seatCap: number | null;
    generalOpen: boolean;
    autoApproveClean: boolean;
    approvalExpectation: string | null;
    customQuestions: string[];
    themeOverride: VenueTheme | null;
    /** The custom hall's saved features, for buildCreateBody. */
    customFeatures: HallFeature[] | null;
    /**
     * Step 6 (integration round, D5): the seating-off marker, for
     * buildCreateBody — the form's create() sends it so the new
     * event is born with the hall and zero tables.
     */
    seatingOff: boolean;
  };
}

export function templateSnapshotFill(snapshot: TemplateSnapshot): TemplateFormFill {
  return {
    meals: snapshot.mealOptions.map((en, i) => ({
      en,
      ar: snapshot.mealOptionsAr[i] ?? "",
    })),
    inviteText: snapshot.inviteText ?? "",
    linkMode: snapshot.linkMode,
    pickMode: snapshot.pickMode,
    doorMode: snapshot.doorMode,
    // Step 3 (E P1): the template's own type label — an old snapshot
    // with no label reads as "custom", so the highlight never claims
    // a preset the template was not saved from.
    eventType: snapshot.eventType ?? "custom",
    // Phase 3 (M6): a hall-less snapshot fills hall: null — the
    // form's applyTemplate turns that into the no-hall choice.
    // Step 6 (D5): a seating-off snapshot fills the hall AS SAVED
    // (venue + design layout) with seatingOff: true — the form
    // keeps the venue and the carried flag tells the server to fan
    // out zero tables, so the new event has the hall with seating
    // off. An old snapshot without the marker fills seatingOff:
    // false — seating on, as before.
    hall:
      snapshot.hall === null
        ? null
        : snapshot.hall.isCustom
          ? {
              kind: "custom",
              venueName: snapshot.hall.venueName,
              layout: snapshot.hall.layout,
              theme: snapshot.hall.theme,
              photo: snapshot.hall.photo,
              features: snapshot.hall.features,
              seatingOff: snapshot.hall.seatingOff === true,
            }
          : {
              kind: "builtin",
              venueId: snapshot.hall.venueId,
              venueName: snapshot.hall.venueName,
              layout: snapshot.hall.layout,
              theme: snapshot.hall.theme,
              photo: snapshot.hall.photo,
              features: snapshot.hall.features,
              seatingOff: snapshot.hall.seatingOff === true,
            },
    carried: {
      seatCap: snapshot.seatCap,
      generalOpen: snapshot.generalOpen,
      autoApproveClean: snapshot.autoApproveClean,
      approvalExpectation: snapshot.approvalExpectation,
      customQuestions: snapshot.customQuestions,
      themeOverride: snapshot.themeOverride,
      customFeatures: snapshot.hall?.features ?? null,
      seatingOff: snapshot.hall?.seatingOff === true,
    },
  };
}

/** The vision suggestion, when the host read a photo (v2.6 P0-6). */
export interface VisionState {
  sources: { label: string; confidence: "clear" | "partial" | "guessed"; note?: string }[];
  couldNotShow: string[];
  warnings: string[];
  peopleVisible: boolean;
}
