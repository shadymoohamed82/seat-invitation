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
import { getVenue, listTablesWithSeats } from "@/lib/venues";
import { listSeatingRules } from "@/lib/seating-rules";
import { listKeepApart } from "@/lib/keep-apart";
import { validateCustomLayout } from "@/lib/shared/layout-generation";
import { getEventOwnerAccountId } from "@/lib/host-accounts";
import { cleanText } from "@/lib/sanitize";
import type { Event, TableWithSeats, Venue } from "@/lib/types";
import type { TableSpec } from "@/lib/types";
import {
  LAYOUTS,
  LEGACY_CINEMA_LAYOUT,
} from "@/lib/shared/demo-layout";

// Check7 slice B: the snapshot schema + template types live in
// shared (template-types.ts) so shared callers need no shim; the
// feature re-exports them so its public surface is unchanged.
import {
  EVENT_TYPE_VALUES,
  templateSnapshotSchema,
  type EventTemplate,
  type TemplateRuleSummary,
  type TemplateSnapshot,
  type TemplateSummary,
} from "@/lib/shared/template-types";
export { templateSnapshotSchema } from "@/lib/shared/template-types";
export type {
  BuiltinTemplateKey,
  EventTemplate,
  TemplateRuleSummary,
  TemplateSnapshot,
  TemplateSummary,
} from "@/lib/shared/template-types";

/** The demo event is public — it can never be the source of a private template. */
export const TEMPLATE_DEMO_MESSAGE = "Templates cannot be saved from the demo event.";

// Check10 slice B: starter templates live in builtin-templates.ts;
// re-exported so this module's public surface is unchanged.
import { builtinTemplateKey } from "./builtin-templates";
export {
  BUILTIN_TEMPLATE_KEYS,
  builtinTemplateId,
  builtinTemplateKey,
  getBuiltinTemplate,
  isBuiltinTemplateId,
  listBuiltinTemplates,
} from "./builtin-templates";

/* ------------------------------------------------------------------ */
/* Snapshot shape (stored as JSON, validated on every read)            */
/* ------------------------------------------------------------------ */

const rulesSummarySchema = z.array(
  z.object({ kind: z.string().min(1).max(32), count: z.number().int().min(0) }),
);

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
    ...(t.straight ? { straight: true } : {}),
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

