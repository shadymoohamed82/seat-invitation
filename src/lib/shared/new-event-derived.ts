/**
 * New-event payload derivations (feature boundaries row 5, slice 5A;
 * D-5-6/D-5-11): the buildCreateBody/template-fill half of the former
 * components/new-event/newEventDerived.ts (852 lines), moved verbatim
 * to shared and split under the file bar. Pure derivations only —
 * client components import this leaf directly, never through a
 * server barrel (1d lesson). Presets/defaults live in
 * ./new-event-presets.ts.
 *
 * The exact validation, POST-body builder and template fill the form
 * composer used to compute inline, unit-testable without rendering
 * React. No behaviour change: same checks, same payload.
 */
import { formatSeatCount, type Dict } from "@/lib/i18n-client";
import { defaultHallSections } from "@/lib/shared/hall-sections";
import type { HallFeature, TableSpec, Venue, VenueTheme } from "@/lib/types";
import { LAYOUTS, LEGACY_CINEMA_LAYOUT } from "@/lib/shared/demo-layout";
import type { TemplateSnapshot } from "@/lib/shared/template-types";
import { featuresForLayout } from "@/lib/shared/layout-generation";
import type { HallSpec } from "@/lib/shared/venue-parsing";
import { hasArabicScript, hasLatinLetters } from "@/lib/sanitize";
import type { WeddingDesignId } from "@/lib/shared/wedding-design";
import type {
  EventTypeKey,
  MealDraft,
  NewEventError,
} from "@/lib/shared/new-event-presets";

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
    /**
     * Creation idempotency (Recovery Phase 2 A): one operation id
     * per create intent, riding the Studio's migration-054 replay
     * (studioOperationId) so a lost/malformed response followed by
     * "try again" replays the same occasion instead of minting a
     * duplicate in the account. Sent only when the event is being
     * saved to the signed-in account — the route refuses an
     * operation id without an account, and an anonymous body must
     * never carry one.
     */
    operationId?: string | null;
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
    /** Design at creation: the effective catalogue design for an
     *  occasion type (hand-picked, else the suggestion). Null /
     *  absent (non-occasion) sends nothing — creation is unchanged. */
    designId?: WeddingDesignId | null;
    /** E11: opt into men/women separated halls (defaults pair). */
    separateHalls?: boolean;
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
  if (input.designId) body.designId = input.designId;
  if (input.aiApproved) body.aiApproved = true;
  if (input.separateHalls) body.hallSections = defaultHallSections();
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
  if (input.signedIn && input.saveToAccount) {
    body.saveToAccount = true;
    if (input.operationId) body.studioOperationId = input.operationId;
  }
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
