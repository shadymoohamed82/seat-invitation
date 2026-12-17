/**
 * Starter templates — extracted verbatim from templates.ts
 * (check10 slice B, god-file split). Code constants, not database
 * rows; templates.ts re-exports this surface unchanged.
 */
import { DEFAULT_VENUES } from "@/lib/venues";
import type { VenueTheme } from "@/lib/types";
import { DEMO_LAYOUT } from "@/lib/shared/demo-layout";
import {
  templateSnapshotSchema,
  type BuiltinTemplateKey,
  type EventTemplate,
  type TemplateSnapshot,
} from "@/lib/shared/template-types";

/* ------------------------------------------------------------------ */
/* Starter templates (Step 5, integration round — D3, Shady 2026-12-09) */
/* ------------------------------------------------------------------ */

/**
 * The read-only starter templates anyone can start from,
 * visible even before signing in. They are CODE CONSTANTS, not
 * database rows (the cleaner of the two shapes the proposal
 * allowed): no migration, no seed step, nothing to deploy per
 * database — and, structurally, they can never be edited, deleted
 * or renamed, because there is no row to edit. They never appear
 * in a host's private list: listTemplates reads the database only,
 * and these ids are never stored there.
 *
 * Each starter mirrors one EVENT_TYPE_PRESETS entry
 * (src/lib/shared/new-event-derived.ts) as a snapshot, so
 * applying one fills exactly what picking that type would suggest
 * — hall, meals, link/pick/door modes — with the same carried
 * settings the presets leave unset (no seat cap, no questions, no
 * theme override, auto-approve-clean off). The annual-dinner
 * starter is the demo setup minus its guests: the Grand Hall
 * (DEMO_LAYOUT — the same code constant the booking engine draws,
 * so the snapshot matches the live venue table for table and
 * apply re-uses the venue row per D6), the demo's two meals,
 * instant pick and QR door — with private links, NOT the demo's
 * own general+open: the demo runs open as the public try-it path
 * (market-readiness item 5), while a starter is a host's own
 * company dinner, invited by name.
 */
export const BUILTIN_TEMPLATE_KEYS: BuiltinTemplateKey[] = [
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
];

export function builtinTemplateId(key: BuiltinTemplateKey): string {
  return `builtin-${key}`;
}

export function isBuiltinTemplateId(id: string): boolean {
  return BUILTIN_TEMPLATE_KEYS.some((k) => builtinTemplateId(k) === id);
}

export function builtinTemplateKey(id: string): BuiltinTemplateKey | null {
  for (const k of BUILTIN_TEMPLATE_KEYS) {
    if (builtinTemplateId(k) === id) return k;
  }
  return null;
}

/**
 * The English fallback name the API carries for a starter. The
 * picker renders the localized name from the dictionary instead
 * (starter*Name keys) — this string is only the fallback for a
 * caller that shows the summary raw.
 */
const BUILTIN_TEMPLATE_NAMES: Record<BuiltinTemplateKey, string> = {
  "annual-dinner": "Annual dinner for 120",
  wedding: "Wedding",
  engagement: "Engagement",
  "katb-kitab": "Katb kitab",
  henna: "Henna night",
  birthday: "Birthday",
  graduation: "Graduation",
  "baby-shower": "Baby shower",
  "standing-reception": "Standing reception",
  conference: "Conference",
};

/**
 * Starters have no save date — they ship with the product. The
 * picker renders them in a fixed section in BUILTIN_TEMPLATE_KEYS
 * order, never sorted with owned rows, so this date is never
 * displayed; it only satisfies the summary shape.
 */
const BUILTIN_TEMPLATE_CREATED_AT = "2026-12-09T00:00:00.000Z";

function builtinSnapshot(key: BuiltinTemplateKey): TemplateSnapshot {
  // The two default meals (EVENT_TYPE_PRESETS meals-on): the same
  // names the preset fills, EN + AR.
  const dinnerMeals = ["Meat dish", "Vegetarian dish"];
  const dinnerMealsAr = ["طبق لحم", "طبق نباتي"];
  const shared = {
    seatCap: null as number | null,
    pickMode: "instant" as const,
    autoApproveClean: false,
    inviteText: null as string | null,
    customQuestions: [] as string[],
    themeOverride: null as VenueTheme | null,
    approvalExpectation: null as string | null,
  };
  // The Grand Hall exactly as the catalogue defines it — theme
  // from the DEFAULT_VENUES constant (no database read, so the
  // starter exists on a fresh database too) and layout from
  // DEMO_LAYOUT (the booking engine's own round layout). Shared by
  // the annual-dinner and wedding starters (Wave 3 Slice 2).
  const grandHall = DEFAULT_VENUES.find((v) => v.id === "grand-hall");
  if (!grandHall) throw new Error("Grand Hall is missing from the venue catalogue");
  const grandHallSnapshot = {
    venueId: "grand-hall",
    venueName: "The Grand Hall",
    isCustom: false,
    hallType: null,
    layout: DEMO_LAYOUT.map((t) => ({ ...t })),
    theme: grandHall.theme,
    features: null,
    photo: null,
  };
  if (key === "annual-dinner") {
    return {
      hall: grandHallSnapshot,
      mealOptions: dinnerMeals,
      mealOptionsAr: dinnerMealsAr,
      linkMode: "private",
      generalOpen: false,
      doorMode: "qr",
      eventType: "annual-dinner",
      ...shared,
    };
  }
  if (
    key === "wedding" ||
    key === "engagement" ||
    key === "katb-kitab" ||
    key === "henna" ||
    key === "birthday" ||
    key === "graduation" ||
    key === "baby-shower"
  ) {
    // Shady 2026-12-13 19:24 + 2026-12-14 18:42 EET: invitation +
    // confirmation only by default — no hall/seating, no meals, ONE
    // general link for all guests (open — the host sends it to
    // everyone), NO QR: a simple confirmation message. Hall view
    // (+3D), seating, meals and QR remain explicit opt-ins after
    // applying, in any combination. The occasion doors share this
    // shape; only the label differs.
    return {
      hall: null,
      mealOptions: [],
      mealOptionsAr: [],
      linkMode: "general",
      generalOpen: true,
      doorMode: "name-list",
      eventType: key,
      ...shared,
    };
  }
  if (key === "standing-reception") {
    return {
      hall: null,
      mealOptions: [],
      mealOptionsAr: [],
      linkMode: "general",
      generalOpen: true,
      doorMode: "name-list",
      eventType: "standing-reception",
      ...shared,
    };
  }
  return {
    hall: null,
    mealOptions: [],
    mealOptionsAr: [],
    linkMode: "private",
    generalOpen: false,
    doorMode: "qr",
    eventType: "conference",
    ...shared,
  };
}

/**
 * The starters, built once on first use — NOT at import time.
 * builtinSnapshot reads DEFAULT_VENUES through the venues shim /
 * seating barrel, and this module sits in a circular import chain
 * (templates -> events/venues shims -> feature barrels): during
 * Next's prerender of /api/templates the barrel can still be
 * partially initialized when this module evaluates, so an
 * import-time build crashed the production build with
 * "Cannot read properties of undefined (reading 'find')"
 * (CI314). Lazy memoization defers the read until a caller
 * actually asks, by which time every module is initialized.
 * Every snapshot is still validated against
 * templateSnapshotSchema on that first build — a bad starter
 * fails loudly on first use, never as a broken hall.
 */
let builtinTemplatesCache: EventTemplate[] | null = null;

function builtinTemplates(): EventTemplate[] {
  if (!builtinTemplatesCache) {
    builtinTemplatesCache = BUILTIN_TEMPLATE_KEYS.map((key) => ({
      id: builtinTemplateId(key),
      name: BUILTIN_TEMPLATE_NAMES[key],
      ownerAccountId: null,
      sourceEventId: null,
      snapshot: templateSnapshotSchema.parse(builtinSnapshot(key)),
      rules: [],
      createdAt: BUILTIN_TEMPLATE_CREATED_AT,
      updatedAt: BUILTIN_TEMPLATE_CREATED_AT,
    }));
  }
  return builtinTemplatesCache;
}

/** All starters, in display order. A copy — callers never mutate the constants. */
export function listBuiltinTemplates(): EventTemplate[] {
  return [...builtinTemplates()];
}

export function getBuiltinTemplate(id: string): EventTemplate | undefined {
  return builtinTemplates().find((t) => t.id === id);
}
