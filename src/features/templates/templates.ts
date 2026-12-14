/**
 * Template library — Variant 2 (full-team round, Phase 2).
 *
 * A template is a saved EVENT setup: the hall (frozen at save time),
 * meals, link mode, pick mode, auto-approve-clean, invite text,
 * questions, theme override, approval expectation, door mode. Private
 * templates only — no sharing, no marketplace, no browsing surface —
 * except the four read-only starter templates (Step 5, D3), which are
 * public code constants anyone may start from and nobody may change.
 *
 * THE NEVER-CARRY RULE (same list as Duplicate v1.4, enforced by
 * construction — the snapshot type has no field for them, and the
 * creation flow builds a fresh event from the snapshot's data
 * through POST /api/events):
 * - guests, bookings, holds, check-ins, guest statuses — the new
 *   event starts with zero guests;
 * - invitation tokens, entry codes — none exist until guests are added;
 * - the host secret, the recovery code, the deputy — the new event
 *   gets a FRESH secret + recovery code; the old ones stay with the
 *   old event;
 * - the door PIN — a per-event credential, never copied (the new
 *   event starts with no PIN; the host sets one in Settings if the
 *   venue needs it);
 * - the numbers deadline — a DATE, and dates never carry (the new
 *   event starts with none; the host sets it fresh);
 * - the old name and the old date — both must be supplied new at
 *   apply time, and a past date is refused.
 *
 * APPLY (Step 6, integration round, E P8): ONE apply path — the
 * creation flow's client fill (the picker fetches the snapshot and
 * the form submits its data through POST /api/events). The server
 * apply route (POST /api/templates/[id]/apply) and the lib
 * applyTemplate behind it were deleted in Step 6: no UI or server
 * caller used them (verified by grep — only their own tests did),
 * and two paths doing the same job had already diverged once (the
 * server path alone de-duplicated a custom hall on re-apply; the
 * client path files a fresh venue row each time — see the Step 6
 * manifest). A template is applied by filling the create form from
 * its snapshot, never by a server-side create.
 *
 * SEATING RULES do not carry either, for a structural reason: every
 * rule names guests (must_together / must_apart / vip_near_stage all
 * store guest ids), and the new event has no guests. Copying the
 * rule rows would point at guests who do not exist; silently
 * dropping them would lie. So the template stores only a COUNT per
 * kind (rules_json) — visible to the host, copied as zero rules —
 * and the UI says so in plain words.
 *
 * TWIN FIDELITY (top acceptance criterion): the hall snapshot is
 * taken from the EVENT's own tables (listTablesWithSeats), not from
 * the venue row — so a hall the host dragged, re-shaped or re-themed
 * after creation is saved exactly as it stands, and applying it
 * rebuilds those exact tables. The venue row is read only for the
 * theme, the feature zones, the photo and the name. A built-in venue
 * is re-used by id on apply (its layout is a code constant, so it
 * cannot drift); a custom hall is re-created from the snapshot, and
 * an identical custom hall already on file is re-used instead of
 * littering "Saved halls" with a duplicate row.
 *
 * GUEST: nothing changes — the invitation, the hall map, the seat
 * pick and the entry card are identical whether the event started
 * from a template or from scratch. No guest is ever invited to next
 * year's dinner by accident (a template carries no guest list).
 * HOST: next year's setup is pick-a-template + name + date + guests.
 * SHADY (operator): his house templates are the done-for-you reuse —
 * the same library, under his account; nothing here sends anything,
 * and no template is ever visible to another host.
 */
import { z } from "@/lib/zod";
import { getDb, row, rows, nowIso } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { getEvent } from "@/lib/events";
// Hall reads are seating-owned (row 5, 5D): via the venues shim (D-5-8, R3).
import { DEFAULT_VENUES, getVenue, listTablesWithSeats } from "@/lib/venues";
import { listSeatingRules } from "@/lib/seating-rules";
import { listKeepApart } from "@/lib/keep-apart";
import { validateCustomLayout } from "@/lib/shared/layout-generation";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import { cleanText } from "@/lib/sanitize";
import type { DoorMode, Event, LinkMode, TableWithSeats, Venue, VenueTheme } from "@/lib/types";
import type { TableSpec } from "@/lib/types";
import {
  DEMO_LAYOUT,
  LAYOUTS,
  LEGACY_CINEMA_LAYOUT,
} from "@/lib/shared/demo-layout";

/** The demo event is public — it can never be the source of a private template. */
export const TEMPLATE_DEMO_MESSAGE = "Templates cannot be saved from the demo event.";

/* ------------------------------------------------------------------ */
/* Snapshot shape (stored as JSON, validated on every read)            */
/* ------------------------------------------------------------------ */

const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long", "row", "square", "oval"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(130),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
  accessible: z.boolean().optional(),
  displayName: z.string().max(64).optional(),
});

const themeSchema = z.object({
  bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

const hallFeatureSchema = z.object({
  label: z.string().min(1).max(32),
  x0: z.number().min(0).max(100),
  x1: z.number().min(0).max(100),
  y0: z.number().min(0).max(100),
  y1: z.number().min(0).max(100),
});

/**
 * Step 3 (integration round, E P1): the preset labels a snapshot
 * may carry. Mirrors EVENT_TYPE_KEYS in
 * src/lib/shared/new-event-derived.ts.
 */
const EVENT_TYPE_VALUES = [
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
] as const;

/**
 * The stored snapshot. A row whose JSON fails this schema is treated
 * as corrupt: reads throw, apply refuses with a plain reason, and no
 * event is ever created from it. Never trust a stored row blindly —
 * a tampered or half-written snapshot must fail loudly, not draw a
 * broken hall.
 */
export const templateSnapshotSchema = z.object({
  /**
   * Phase 3 (M6): the hall is nullable — a no-hall event saves a
   * hall-less snapshot (hall: null). When a hall IS present the
   * same validation applies as before (layout min 1: a saved hall
   * must always be drawable). Old snapshots (hall required) still
   * parse: null is an addition, not a replacement.
   */
  hall: z
    .object({
      venueId: z.string().min(1).max(128),
      venueName: z.string().min(1).max(120),
      isCustom: z.boolean(),
      hallType: z.string().nullable(),
      layout: z.array(tableSpecSchema).min(1).max(34),
      theme: themeSchema,
      features: z.array(hallFeatureSchema).max(8).nullable(),
      photo: z.string().max(400_000).nullable(),
      /**
       * Step 6 (integration round, D5 — the real fix): a hall
       * event saved with seating turned OFF carries this marker.
       * The layout is still the venue's design layout (≥1 table,
       * always drawable) — seating-off is a property of the EVENT
       * (zero tables), not of the hall design, so the snapshot
       * keeps the design and the marker says "apply with zero
       * tables". Optional so snapshots saved before Step 6 still
       * parse; absent means seating on, as before.
       */
      seatingOff: z.boolean().optional(),
    })
    .nullable(),
  /** Phase 3 (M6): mealOptions may be [] — a no-meal event. */
  mealOptions: z.array(z.string().min(1).max(64)).max(8),
  mealOptionsAr: z.array(z.string().max(64)).max(8),
  linkMode: z.enum(["private", "general"]),
  generalOpen: z.boolean(),
  seatCap: z.number().int().min(1).nullable(),
  pickMode: z.enum(["instant", "approval"]),
  autoApproveClean: z.boolean(),
  inviteText: z.string().max(500).nullable(),
  customQuestions: z.array(z.string().max(200)).max(10),
  themeOverride: themeSchema.nullable(),
  approvalExpectation: z.string().max(500).nullable(),
  doorMode: z.enum(["qr", "name-list"]),
  /**
   * Step 3 (integration round, E P1): the preset label the source
   * event was created as — a label only, never read by any behaviour
   * branch. Optional so snapshots saved before Step 3 still parse;
   * apply defaults a missing label to "custom". The values mirror
   * EVENT_TYPE_KEYS in src/lib/shared/new-event-derived.ts
   * (this server lib does not import a component module).
   */
  eventType: z.enum(EVENT_TYPE_VALUES).optional(),
});

export type TemplateSnapshot = z.infer<typeof templateSnapshotSchema>;

/** What the source event's seating rules reduce to: counts only, never guest ids. */
export interface TemplateRuleSummary {
  kind: string;
  count: number;
}

const rulesSummarySchema = z.array(
  z.object({ kind: z.string().min(1).max(32), count: z.number().int().min(0) }),
);

export interface EventTemplate {
  id: string;
  name: string;
  ownerAccountId: string | null;
  sourceEventId: string | null;
  snapshot: TemplateSnapshot;
  rules: TemplateRuleSummary[];
  createdAt: string;
  updatedAt: string;
}

/** The list view: everything the picker needs, without the photo or the full layout. */
export interface TemplateSummary {
  id: string;
  name: string;
  sourceEventId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Phase 3 (M6): null for a hall-less template. */
  venueName: string | null;
  /**
   * Step 5 (integration round, D4 follow-up): the venue's id, null
   * for a hall-less template. The hall line localizes the venue
   * name from it (templateHallLine) — a built-in venue's Arabic
   * name lives in VENUE_I18N, so the picker row must not show the
   * English name in Arabic. Custom venues have no entry there and
   * fall back to the stored name.
   */
  venueId: string | null;
  tables: number;
  seats: number;
  meals: string[];
  /**
   * Step 6 fix (D-1): the Arabic meal names, parallel to `meals`
   * (snapshot.mealOptionsAr). Optional so hand-built summary
   * literals keep compiling; templateSummary always sets it. The
   * shared row renders meals through mealOptionsLine, which falls
   * back to the English name per item when an Arabic name is
   * missing — without this the row leaked English into Arabic.
   */
  mealsAr?: string[];
  linkMode: LinkMode;
  pickMode: "instant" | "approval";
  seatCap: number | null;
  doorMode: DoorMode;
  /** Seating rules the source event had — shown, never carried. */
  rulesCarried: 0;
  rulesNotCarried: number;
  /**
   * Step 6 (integration round, D5): true when the snapshot's hall
   * was saved with seating turned off — the hall has a venue but
   * the event has no seats. The row renders "Seating off" instead
   * of a tables/seats count. Optional so older call sites that
   * build a summary literal by hand keep compiling; templateSummary
   * always sets it.
   */
  seatingOff?: boolean;
  /**
   * Step 6 (integration round, E P6/P7): the SOURCE event's name,
   * for the "Saved … · from …" meta line every list shows. Null
   * when the template has no source event (a starter) or the source
   * event is gone. Filled by attachSourceEventNames — the summary
   * builder itself is sync and cannot read the event row, so it
   * leaves null and the list paths enrich it.
   */
  sourceEventName?: string | null;
  /**
   * Step 5 (integration round, D3): present only on a starter
   * template — the key the picker uses to render its localized
   * name + description from the dictionary. Owned templates never
   * carry it; their name is the host's own text.
   */
  builtinKey?: BuiltinTemplateKey;
}

export function templateSummary(t: EventTemplate): TemplateSummary {
  // Phase 3 (M6): a hall-less snapshot has no venue, no tables and
  // no seats — the summary says so (venueName null, 0/0) instead of
  // reading a hall that is not there.
  const hall = t.snapshot.hall;
  const seats = hall ? hall.layout.reduce((n, tb) => n + tb.seats, 0) : 0;
  const builtinKey = builtinTemplateKey(t.id);
  return {
    id: t.id,
    name: t.name,
    sourceEventId: t.sourceEventId,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    venueName: hall ? hall.venueName : null,
    venueId: hall ? hall.venueId : null,
    tables: hall ? hall.layout.length : 0,
    seats,
    meals: t.snapshot.mealOptions,
    mealsAr: t.snapshot.mealOptionsAr,
    linkMode: t.snapshot.linkMode,
    pickMode: t.snapshot.pickMode,
    seatCap: t.snapshot.seatCap,
    doorMode: t.snapshot.doorMode,
    rulesCarried: 0,
    rulesNotCarried: t.rules.reduce((n, r) => n + r.count, 0),
    seatingOff: hall?.seatingOff === true,
    sourceEventName: null,
    ...(builtinKey ? { builtinKey } : {}),
  };
}

/**
 * Step 6 (integration round, E P6/P7): fill the source-event
 * names the sync templateSummary cannot read. One lookup per
 * distinct source event (lists are small — a host's library is
 * rarely more than a few dozen rows); a source event that is gone
 * leaves its name null and the row simply shows no "from …".
 * Summaries without a source event (starters, or a null source)
 * pass through untouched. Returns NEW objects — the input list is
 * never mutated.
 */
export async function attachSourceEventNames(
  summaries: TemplateSummary[],
): Promise<TemplateSummary[]> {
  const ids = [...new Set(summaries.map((s) => s.sourceEventId).filter((id): id is string => id !== null))];
  if (ids.length === 0) return summaries;
  const names = new Map<string, string>();
  for (const id of ids) {
    const event = await getEvent(id);
    if (event) names.set(id, event.name);
  }
  return summaries.map((s) =>
    s.sourceEventId === null
      ? s
      : { ...s, sourceEventName: names.get(s.sourceEventId) ?? null },
  );
}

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
export type BuiltinTemplateKey =
  | "annual-dinner"
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower"
  | "standing-reception"
  | "conference";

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
 * The starters, built once. Every snapshot is validated
 * against templateSnapshotSchema here, so a bad starter fails at
 * import time — never as a broken hall in the picker.
 */
const BUILTIN_TEMPLATES: EventTemplate[] = BUILTIN_TEMPLATE_KEYS.map((key) => ({
  id: builtinTemplateId(key),
  name: BUILTIN_TEMPLATE_NAMES[key],
  ownerAccountId: null,
  sourceEventId: null,
  snapshot: templateSnapshotSchema.parse(builtinSnapshot(key)),
  rules: [],
  createdAt: BUILTIN_TEMPLATE_CREATED_AT,
  updatedAt: BUILTIN_TEMPLATE_CREATED_AT,
}));

/** All starters, in display order. A copy — callers never mutate the constants. */
export function listBuiltinTemplates(): EventTemplate[] {
  return [...BUILTIN_TEMPLATES];
}

export function getBuiltinTemplate(id: string): EventTemplate | undefined {
  return BUILTIN_TEMPLATES.find((t) => t.id === id);
}

function mapTemplate(r: Record<string, unknown>): EventTemplate {
  let snapshot: unknown;
  let rules: unknown;
  try {
    snapshot = JSON.parse(String(r.snapshot_json));
  } catch {
    throw new Error("This template is damaged and cannot be used.");
  }
  try {
    rules = JSON.parse(String(r.rules_json ?? "[]"));
  } catch {
    rules = [];
  }
  const parsed = templateSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new Error("This template is damaged and cannot be used.");
  }
  const rulesParsed = rulesSummarySchema.safeParse(rules);
  return {
    id: r.id as string,
    name: r.name as string,
    ownerAccountId: (r.owner_account_id as string | null) ?? null,
    sourceEventId: (r.source_event_id as string | null) ?? null,
    snapshot: parsed.data,
    rules: rulesParsed.success ? rulesParsed.data : [],
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export async function getTemplate(id: string): Promise<EventTemplate | undefined> {
  const db = await getDb();
  const found = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM event_templates WHERE id = ?`).get(id),
  );
  if (!found) return undefined;
  return mapTemplate(found);
}

/**
 * Templates visible to a caller: the signed-in account's own, plus
 * — when the caller proves host access to an event — the templates
 * saved from that event (the secret-link host's library, which has
 * no account to key on). A caller with neither sees nothing.
 */
export async function listTemplates(
  accountId: string | null,
  sourceEventId: string | null,
): Promise<EventTemplate[]> {
  const db = await getDb();
  const byId = new Map<string, EventTemplate>();
  if (accountId) {
    const owned = rows<Record<string, unknown>>(
      await db
        .prepare(`SELECT * FROM event_templates WHERE owner_account_id = ? ORDER BY created_at DESC`)
        .all(accountId),
    );
    for (const r of owned) byId.set(r.id as string, mapTemplate(r));
  }
  if (sourceEventId) {
    const fromEvent = rows<Record<string, unknown>>(
      await db
        .prepare(`SELECT * FROM event_templates WHERE source_event_id = ? ORDER BY created_at DESC`)
        .all(sourceEventId),
    );
    for (const r of fromEvent) byId.set(r.id as string, mapTemplate(r));
  }
  return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/* ------------------------------------------------------------------ */
/* Save                                                               */
/* ------------------------------------------------------------------ */

/**
 * Step 2 (feature boundaries, 2d): the template-name rule, shared by
 * save + rename (the two identical checks lived in both functions).
 */
function cleanTemplateName(name: string): string {
  const cleanName = cleanText(name);
  if (!cleanName) throw new Error("Name is required");
  if (cleanName.length > 120) throw new Error("Name is too long — at most 120 characters");
  return cleanName;
}

/**
 * Step 2 (feature boundaries, 2d): the event's own tables as snapshot
 * table specs (the twin as it stands, after any drag or re-shape).
 * accessible: false is the same hall as no accessible flag (the editor
 * only ever stores true); omitting it keeps the snapshot byte-equal
 * to the venue row it came from, so apply re-uses that row instead
 * of filing a twin.
 */
function hallLayoutFromTables(tables: TableWithSeats[]): TableSpec[] {
  return tables.map((t) => ({
    label: t.label,
    kind: t.kind,
    x: t.x,
    y: t.y,
    vip: t.vip,
    seats: t.seats.length,
    ...(t.scale !== undefined ? { scale: t.scale } : {}),
    ...(t.hPct !== undefined ? { hPct: t.hPct } : {}),
    ...(t.orient !== undefined ? { orient: t.orient } : {}),
    ...(t.accessible ? { accessible: true } : {}),
    ...(t.displayName !== undefined ? { displayName: t.displayName } : {}),
  }));
}

/**
 * Step 2 (feature boundaries, 2d): the venue's DESIGN layout — a
 * custom venue's stored layoutJson, a built-in's catalogue layout —
 * exactly what turning seating back on would rebuild. Used when the
 * event has seating turned off and therefore no tables of its own.
 */
function hallLayoutFromVenue(venue: Venue): TableSpec[] {
  return (
    venue.layoutJson ??
    (venue.layout === "cinema" ? LEGACY_CINEMA_LAYOUT : LAYOUTS[venue.layout])
  ).map((t) => ({ ...t }));
}

/**
 * Step 2 (feature boundaries, 2d): the hall step of the snapshot.
 *
 * Phase 3 (M6): a no-hall event saves a hall-less snapshot
 * (hall: null) — the venue lookup, the photo read and the layout
 * validation are all hall work and are skipped.
 *
 * Step 6 (integration round, D5 — the real fix): a hall WITH
 * seating turned off (general admission) is NO LONGER refused.
 * It has a venue but zero tables on the event, so the snapshot
 * keeps the VENUE's design layout (the hall as designed — the
 * same layout setEventSeating rebuilds from when seating turns
 * back on) plus a `seatingOff: true` marker, and apply creates
 * the new event with that venue and zero tables. The old refusal
 * ("no seats to save") is gone: a hall with seating off is a
 * legitimate recurring setup, and refusing it left the host with
 * no template path at all. The layout is still validated and
 * still ≥1 table — seating-off is a property of the event, not
 * of the hall design, so a saved hall stays drawable.
 */
async function snapshotHall(source: Event): Promise<TemplateSnapshot["hall"]> {
  // The tables are read first, exactly as the single function did —
  // a hall-less event still reads them (and ignores them) before
  // the venueId check below.
  const tables = await listTablesWithSeats(source.id);
  if (source.venueId === null) return null;
  const venue = await getVenue(source.venueId);
  if (!venue) throw new Error("Venue not found");
  const seatingOff = tables.length === 0;
  // The PHOTO must be the raw stored value (a data URL, or null) —
  // getVenue maps it to a served URL (/api/venues/<id>/photo), and
  // snapshotting that URL would chain the new event's photo to the
  // OLD venue row: delete the old venue and the photo breaks. The
  // snapshot owns its own copy of the bytes.
  const rawPhotoRow = row<{ photo: string | null }>(
    await (await getDb())
      .prepare(`SELECT photo FROM venues WHERE id = ?`)
      .get(source.venueId),
  );
  const rawPhoto = rawPhotoRow?.photo ? rawPhotoRow.photo : null;
  // Seated: the layout is the event's own tables (the twin as it
  // stands, after any drag or re-shape). Seating-off: the event
  // has no tables, so the layout is the venue's design layout.
  const layout: TableSpec[] = seatingOff
    ? hallLayoutFromVenue(venue)
    : hallLayoutFromTables(tables);
  const problems = validateCustomLayout(layout, venue.features ?? undefined);
  if (problems.length > 0) {
    throw new Error(`This hall cannot be saved — ${problems[0]}`);
  }
  return {
    venueId: venue.id,
    venueName: venue.name,
    isCustom: venue.isCustom,
    hallType: venue.hallType,
    layout,
    theme: venue.theme,
    features: venue.features,
    photo: rawPhoto,
    ...(seatingOff ? { seatingOff: true as const } : {}),
  };
}

/**
 * Step 2 (feature boundaries, 2d): the rules step of the snapshot —
 * counts only, never guest ids. Every rule names guests, and guest
 * ids must never be stored in a template (they would point at people
 * who do not exist on the next event).
 */
async function snapshotRules(sourceId: string): Promise<TemplateRuleSummary[]> {
  const rules = await listSeatingRules(sourceId);
  const keepApart = await listKeepApart(sourceId);
  const counts = new Map<string, number>();
  for (const rule of rules) counts.set(rule.kind, (counts.get(rule.kind) ?? 0) + 1);
  if (keepApart.length > 0) {
    counts.set("must_apart", (counts.get("must_apart") ?? 0) + keepApart.length);
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => (a.kind < b.kind ? -1 : 1));
}

/**
 * Step 2 (feature boundaries, 2d): the settings step of the snapshot —
 * everything the new event inherits, assembled from the source event
 * row. The preset label rides the snapshot so apply can highlight
 * the type the template was saved from. An event with no recorded
 * label (a pre-016 row, or a label outside the six keys) saves no
 * label — apply defaults it to "custom".
 */
function buildTemplateSnapshot(
  source: Event,
  hall: TemplateSnapshot["hall"],
): TemplateSnapshot {
  const eventType = (EVENT_TYPE_VALUES as readonly string[]).includes(
    source.eventType ?? "",
  )
    ? (source.eventType as (typeof EVENT_TYPE_VALUES)[number])
    : undefined;
  return {
    hall,
    mealOptions: source.mealOptions,
    mealOptionsAr: source.mealOptionsAr,
    linkMode: source.linkMode,
    generalOpen: source.generalOpen,
    seatCap: source.seatCap,
    pickMode: source.pickMode,
    autoApproveClean: source.autoApproveClean,
    inviteText: source.inviteText,
    customQuestions: source.customQuestions,
    themeOverride: source.themeOverride,
    approvalExpectation: source.approvalExpectation,
    doorMode: source.doorMode,
    eventType,
  };
}

/**
 * Freeze an event's setup into a named template. The hall comes from
 * the event's own tables (the twin as it stands, after any drag or
 * re-shape), the settings from the event row, the rules as counts.
 * Guests, secrets, dates, PINs and deadlines are never read here —
 * there is no code path that could carry them.
 */
export async function createTemplateFromEvent(
  sourceId: string,
  name: string,
  ownerAccountId: string | null,
): Promise<EventTemplate> {
  const cleanName = cleanTemplateName(name);
  const source = await getEvent(sourceId);
  if (!source) throw new Error("Event not found");
  const hall = await snapshotHall(source);
  const ruleSummary = await snapshotRules(sourceId);
  const snapshot = buildTemplateSnapshot(source, hall);
  // The snapshot is validated before it is stored, so a row can never
  // be written that apply would refuse to read.
  templateSnapshotSchema.parse(snapshot);
  const owner = ownerAccountId ?? (await getEventOwnerAccountId(sourceId));
  const id = newId();
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO event_templates (id, name, owner_account_id, source_event_id, snapshot_json, rules_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      cleanName,
      owner,
      sourceId,
      JSON.stringify(snapshot),
      JSON.stringify(ruleSummary),
      nowIso(),
      nowIso(),
    );
  const created = await getTemplate(id);
  if (!created) throw new Error("Template could not be saved");
  return created;
}

export async function renameTemplate(id: string, name: string): Promise<EventTemplate> {
  const cleanName = cleanTemplateName(name);
  const db = await getDb();
  const existing = await getTemplate(id);
  if (!existing) throw new Error("Template not found");
  await db
    .prepare(`UPDATE event_templates SET name = ?, updated_at = ? WHERE id = ?`)
    .run(cleanName, nowIso(), id);
  return (await getTemplate(id)) ?? existing;
}

/**
 * Delete a template. Events already made from it are unaffected —
 * apply copies the hall into the new event's own tables and venue,
 * so nothing of the applied event points back at the template.
 * Deleting twice answers "not found" (the row is gone); it is not
 * an error the host has to recover from.
 */
export async function deleteTemplate(id: string): Promise<boolean> {
  const db = await getDb();
  const { changes } = await db
    .prepare(`DELETE FROM event_templates WHERE id = ?`)
    .run(id);
  return changes > 0;
}

