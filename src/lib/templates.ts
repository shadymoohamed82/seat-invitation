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
 * construction — the snapshot type has no field for them, and apply
 * builds a fresh event through createEventWithHostSecret):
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
import { z } from "zod";
import { getDb, row, rows, nowIso } from "./db";
import { newId } from "./tokens";
import {
  createEventWithHostSecret,
  deleteEvent,
  getEvent,
  listTablesWithSeats,
  updateEventSettings,
} from "./events";
import { createCustomVenue, DEFAULT_VENUES, getVenue } from "./venues";
import { listSeatingRules } from "./seating-rules";
import { listKeepApart } from "./keep-apart";
import { tableOverlapsDanceFloor, validateCustomLayout } from "./custom-venue";
import { DEMO_EVENT_ID } from "./demo";
import { getEventOwnerAccountId, claimEvent } from "./host-accounts";
import { hostLink } from "./host-auth";
import { cleanText, isRealDateTime } from "./sanitize";
import type { DoorMode, Event, LinkMode, VenueTheme } from "./types";
import type { HallFeature, TableSpec } from "./layout";
import {
  DANCE_FLOOR_FEATURE,
  DEMO_LAYOUT,
  ENTRANCE_FEATURE,
  STAGE_FEATURE,
} from "./layout";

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
 * src/components/new-event/newEventDerived.ts.
 */
const EVENT_TYPE_VALUES = [
  "annual-dinner",
  "wedding",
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
   * EVENT_TYPE_KEYS in src/components/new-event/newEventDerived.ts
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
  linkMode: LinkMode;
  pickMode: "instant" | "approval";
  seatCap: number | null;
  doorMode: DoorMode;
  /** Seating rules the source event had — shown, never carried. */
  rulesCarried: 0;
  rulesNotCarried: number;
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
    linkMode: t.snapshot.linkMode,
    pickMode: t.snapshot.pickMode,
    seatCap: t.snapshot.seatCap,
    doorMode: t.snapshot.doorMode,
    rulesCarried: 0,
    rulesNotCarried: t.rules.reduce((n, r) => n + r.count, 0),
    ...(builtinKey ? { builtinKey } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Starter templates (Step 5, integration round — D3, Shady 2026-12-09) */
/* ------------------------------------------------------------------ */

/**
 * The four read-only starter templates anyone can start from,
 * visible even before signing in. They are CODE CONSTANTS, not
 * database rows (the cleaner of the two shapes the proposal
 * allowed): no migration, no seed step, nothing to deploy per
 * database — and, structurally, they can never be edited, deleted
 * or renamed, because there is no row to edit. They never appear
 * in a host's private list: listTemplates reads the database only,
 * and these ids are never stored there.
 *
 * Each starter mirrors one EVENT_TYPE_PRESETS entry
 * (src/components/new-event/newEventDerived.ts) as a snapshot, so
 * applying one fills exactly what picking that type would suggest
 * — hall, meals, link/pick/door modes — with the same carried
 * settings the presets leave unset (no seat cap, no questions, no
 * theme override, auto-approve-clean off). The annual-dinner
 * starter is the demo setup minus its guests: the Grand Hall
 * (DEMO_LAYOUT — the same code constant the booking engine draws,
 * so the snapshot matches the live venue table for table and
 * apply re-uses the venue row per D6), the demo's two meals, the
 * demo's private links, instant pick and QR door.
 */
export type BuiltinTemplateKey =
  | "annual-dinner"
  | "wedding"
  | "standing-reception"
  | "conference";

export const BUILTIN_TEMPLATE_KEYS: BuiltinTemplateKey[] = [
  "annual-dinner",
  "wedding",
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
  if (key === "annual-dinner") {
    // The Grand Hall exactly as the catalogue defines it — theme
    // from the DEFAULT_VENUES constant (no database read, so the
    // starter exists on a fresh database too) and layout from
    // DEMO_LAYOUT (the booking engine's own round layout).
    const grandHall = DEFAULT_VENUES.find((v) => v.id === "grand-hall");
    if (!grandHall) throw new Error("Grand Hall is missing from the venue catalogue");
    return {
      hall: {
        venueId: "grand-hall",
        venueName: "The Grand Hall",
        isCustom: false,
        hallType: null,
        layout: DEMO_LAYOUT.map((t) => ({ ...t })),
        theme: grandHall.theme,
        features: null,
        photo: null,
      },
      mealOptions: dinnerMeals,
      mealOptionsAr: dinnerMealsAr,
      linkMode: "private",
      generalOpen: false,
      doorMode: "qr",
      eventType: "annual-dinner",
      ...shared,
    };
  }
  if (key === "wedding") {
    return {
      hall: null,
      mealOptions: dinnerMeals,
      mealOptionsAr: dinnerMealsAr,
      linkMode: "general",
      // F-1: a general link with unstated generalOpen opens; the
      // starter states it — the wedding link spreads.
      generalOpen: true,
      doorMode: "name-list",
      eventType: "wedding",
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
 * The four starters, built once. Every snapshot is validated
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

/** All four starters, in display order. A copy — callers never mutate the constants. */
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
  const cleanName = cleanText(name);
  if (!cleanName) throw new Error("Name is required");
  if (cleanName.length > 120) throw new Error("Name is too long — at most 120 characters");
  const source = await getEvent(sourceId);
  if (!source) throw new Error("Event not found");
  if (sourceId === DEMO_EVENT_ID) throw new Error(TEMPLATE_DEMO_MESSAGE);
  // Phase 3 (M6): a no-hall event saves a hall-less snapshot
  // (hall: null) — the venue lookup, the photo read and the layout
  // validation are all hall work and are skipped. A hall WITH
  // seating turned off (general admission) is NOT hall-less: it has
  // a venue but no seats to save, so it is refused with a plain
  // reason instead of saving a template that would lose the venue
  // (hall: null) or carry an undrawable empty layout. Duplicating
  // the event still reuses that setup (duplicate forwards venueId).
  const tables = await listTablesWithSeats(sourceId);
  let hall: TemplateSnapshot["hall"];
  if (source.venueId === null) {
    hall = null;
  } else {
    const venue = await getVenue(source.venueId);
    if (!venue) throw new Error("Venue not found");
    if (tables.length === 0) {
      throw new Error(
        "This event has a hall but no seats to save — turn seating on to save it as a template.",
      );
    }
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
    const layout: TableSpec[] = tables.map((t) => ({
      label: t.label,
      kind: t.kind,
      x: t.x,
      y: t.y,
      vip: t.vip,
      seats: t.seats.length,
      ...(t.scale !== undefined ? { scale: t.scale } : {}),
      ...(t.hPct !== undefined ? { hPct: t.hPct } : {}),
      ...(t.orient !== undefined ? { orient: t.orient } : {}),
      // accessible: false is the same hall as no accessible flag (the
      // editor only ever stores true); omitting it keeps the snapshot
      // byte-equal to the venue row it came from, so apply re-uses
      // that row instead of filing a twin.
      ...(t.accessible ? { accessible: true } : {}),
      ...(t.displayName !== undefined ? { displayName: t.displayName } : {}),
    }));
    const problems = validateCustomLayout(layout, venue.features ?? undefined);
    if (problems.length > 0) {
      throw new Error(`This hall cannot be saved — ${problems[0]}`);
    }
    hall = {
      venueId: venue.id,
      venueName: venue.name,
      isCustom: venue.isCustom,
      hallType: venue.hallType,
      layout,
      theme: venue.theme,
      features: venue.features,
      photo: rawPhoto,
    };
  }
  // Rules reduce to counts: every rule names guests, and guest ids
  // must never be stored in a template (they would point at people
  // who do not exist on the next event).
  const rules = await listSeatingRules(sourceId);
  const keepApart = await listKeepApart(sourceId);
  const counts = new Map<string, number>();
  for (const rule of rules) counts.set(rule.kind, (counts.get(rule.kind) ?? 0) + 1);
  if (keepApart.length > 0) {
    counts.set("must_apart", (counts.get("must_apart") ?? 0) + keepApart.length);
  }
  const ruleSummary: TemplateRuleSummary[] = [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => (a.kind < b.kind ? -1 : 1));
  // Step 3 (E P1): the preset label rides the snapshot so apply can
  // highlight the type the template was saved from. An event with no
  // recorded label (a pre-016 row, or a label outside the six keys)
  // saves no label — apply defaults it to "custom".
  const eventType = (EVENT_TYPE_VALUES as readonly string[]).includes(
    source.eventType ?? "",
  )
    ? (source.eventType as (typeof EVENT_TYPE_VALUES)[number])
    : undefined;
  const snapshot: TemplateSnapshot = {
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
  const cleanName = cleanText(name);
  if (!cleanName) throw new Error("Name is required");
  if (cleanName.length > 120) throw new Error("Name is too long — at most 120 characters");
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

/* ------------------------------------------------------------------ */
/* Apply                                                              */
/* ------------------------------------------------------------------ */

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

function snapshotsEqual(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

/**
 * The feature list a venue filed without one ends up with (the same
 * default createCustomVenue applies): stage + entrance, plus a dance
 * floor unless a table already covers it. A snapshot with
 * features: null files exactly this list, so the dedupe comparison
 * below must expect it — otherwise every apply would file a twin row.
 */
function expectedFeatures(hall: NonNullable<TemplateSnapshot["hall"]>): HallFeature[] {
  if (hall.features !== null) return hall.features;
  return [
    STAGE_FEATURE,
    ENTRANCE_FEATURE,
    ...(hall.layout.some((t) => tableOverlapsDanceFloor(t)) ? [] : [DANCE_FLOOR_FEATURE]),
  ];
}

/**
 * The custom venue for an applied hall. An identical hall already on
 * file (same tables, theme, features and photo) is re-used, so
 * applying one template twice does not litter "Saved halls" with
 * twin rows. A hall edited since it was filed no longer matches, so
 * the next apply files a fresh row from the snapshot — the template
 * never reads a live venue row, so it can never drift.
 */
async function findOrCreateTemplateVenue(
  hall: NonNullable<TemplateSnapshot["hall"]>,
): Promise<string> {
  const db = await getDb();
  const customs = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT id, layout_json, features_json, theme, photo FROM venues WHERE is_custom = 1`)
      .all(),
  );
  const expected = expectedFeatures(hall);
  // Tables come back ORDER BY label from the event, but the venue
  // row stores them in creation order (T-01, T-02, L-01 vs L-01,
  // T-01, T-02) — compare as SETS keyed by label, or the same hall
  // never matches and every apply files a twin row.
  const byLabel = <T extends { label: string }>(arr: T[]): T[] =>
    [...arr].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  for (const v of customs) {
    try {
      const layout = JSON.parse(String(v.layout_json));
      const features = v.features_json ? JSON.parse(String(v.features_json)) : null;
      const theme = JSON.parse(String(v.theme));
      // The stored photo is "" when there is none; the snapshot
      // holds null for the same case — normalise before comparing.
      if (
        snapshotsEqual(byLabel(layout), byLabel(hall.layout)) &&
        snapshotsEqual(byLabel(features ?? []), byLabel(expected)) &&
        snapshotsEqual(theme, hall.theme) &&
        (v.photo as string | null) === (hall.photo ?? "")
      ) {
        return v.id as string;
      }
    } catch {
      // A corrupt venue row is not this template's problem — skip it.
      continue;
    }
  }
  const created = await createCustomVenue({
    name: hall.venueName,
    layout: hall.layout,
    theme: hall.theme,
    photo: hall.photo,
    features: hall.features,
  });
  return created.id;
}

export interface ApplyTemplateInput {
  name: string;
  date: string;
  /** Save the new event to this account (the create route's claim step). */
  saveAccountId?: string | null;
  /** Origin for the host link, when the caller has one. */
  origin?: string;
}

export async function applyTemplate(
  templateId: string,
  input: ApplyTemplateInput,
): Promise<{
  event: Event;
  hostSecret: string;
  recoveryCode: string;
  hostLink: string | null;
  claimed: boolean;
  warning?: string;
}> {
  const template = await getTemplate(templateId);
  if (!template) throw new Error("Template not found");
  const name = cleanText(input.name);
  if (!name) throw new Error("Name is required");
  if (!isRealDateTime(input.date)) {
    throw new Error("That date could not be read — pick it from the calendar");
  }
  if (new Date(input.date).getTime() < Date.now()) {
    throw new Error("That date is in the past.");
  }
  const s = template.snapshot;
  // Phase 3 (M6): a hall-less snapshot applies straight through —
  // venueId: null, so the new event is created with venue_id NULL.
  // No hall means no layout to re-validate and no venue to resolve.
  // A hall snapshot takes the existing path below, unchanged.
  let venueId: string | null;
  if (s.hall === null) {
    venueId = null;
  } else {
    // The hall is re-validated at apply time, not just at save time:
    // the layout rules may have tightened since the template was
    // saved, and a hall that can no longer be drawn must be refused
    // with a reason — never created half-drawn. Nothing is written
    // before this check passes.
    const problems = validateCustomLayout(s.hall.layout, s.hall.features ?? undefined);
    if (problems.length > 0) {
      throw new Error(`This template's hall can no longer be drawn — ${problems[0]}`);
    }
    if (!s.hall.isCustom) {
      // A built-in venue's layout is a code constant, so re-using it
      // cannot drift. If it was retired since the template was saved,
      // fall back to a custom venue filed from the snapshot instead of
      // refusing a template that is still perfectly good.
      const venue = await getVenue(s.hall.venueId);
      venueId = venue ? venue.id : await findOrCreateTemplateVenue(s.hall);
    } else {
      venueId = await findOrCreateTemplateVenue(s.hall);
    }
  }
  const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
    name,
    date: input.date,
    venueId,
    linkMode: s.linkMode,
    generalOpen: s.generalOpen,
    seatCap: s.seatCap,
    mealOptions: s.mealOptions,
    mealOptionsAr: s.mealOptionsAr,
    inviteText: s.inviteText ?? undefined,
    customQuestions: s.customQuestions,
    themeOverride: s.themeOverride,
    pickMode: s.pickMode,
    doorMode: s.doorMode,
    // Step 3 (E P1): the snapshot's preset label rides the new event,
    // so the server apply path records the same type the form path
    // does (fill.eventType ?? "custom"). An old snapshot with no
    // label reads as "custom" — no preset — on both paths.
    eventType: s.eventType ?? "custom",
  });
  // autoApproveClean + approvalExpectation are settings, not creation
  // fields. They land right after creation; if the patch fails, the
  // half-applied event is deleted instead of going live with the
  // wrong rules — a template apply is all-or-nothing.
  try {
    await updateEventSettings(
      event.id,
      {
        autoApproveClean: s.autoApproveClean,
        approvalExpectation: s.approvalExpectation,
      },
      "host",
    );
  } catch (err) {
    await deleteEvent(event.id);
    throw err;
  }
  // The account claim is optional, exactly as in POST /api/events:
  // a failed claim must never strand the event or lose the secret.
  let claimed = false;
  let warning: string | undefined;
  if (input.saveAccountId) {
    try {
      const result = await claimEvent(event.id, input.saveAccountId);
      claimed = result.outcome === "claimed" || result.outcome === "already_mine";
      if (!claimed) {
        warning =
          "The event was created but could not be saved to your account — it is still yours through the host link below.";
      }
    } catch {
      try {
        claimed = (await getEventOwnerAccountId(event.id)) === input.saveAccountId;
      } catch {
        claimed = false;
      }
      if (!claimed) {
        warning =
          "The event was created but could not be saved to your account — it is still yours through the host link below.";
      }
    }
  }
  const fresh = await getEvent(event.id);
  return {
    event: fresh ?? event,
    hostSecret,
    recoveryCode,
    hostLink: input.origin ? hostLink(input.origin, event.id, hostSecret) : null,
    claimed,
    ...(warning ? { warning } : {}),
  };
}
