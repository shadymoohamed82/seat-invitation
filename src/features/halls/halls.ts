/**
 * My halls — the versioned hall asset (Wave 3 Slice 3; atlas
 * W3-03/W3-04, audit T3/T4, wedding/host/hall design §HO).
 *
 * A hall belongs to ONE account and remembers its photo, twin,
 * setups, defaults and past nights, so a repeat client night starts
 * in one tap. Laws enforced here, by construction:
 * - VERSIONED: editing a setup inserts a new hall_setup_versions
 *   row (append-only). Events pin hall_id + hall_setup_version_id at
 *   creation; their own tables/seats are the snapshot, so editing a
 *   hall never silently moves a booked guest.
 * - ISOLATED: every read/write is owner-scoped in SQL. Another
 *   account's hall is indistinguishable from a missing one (null /
 *   404 at the route) — existence itself is private.
 * - PHOTO BY HASH: hall_photos is content-addressed (SHA-256 of the
 *   data URL). Saving the same photo into any hall/version/night
 *   inserts nothing; events reference the hall, never a photo copy.
 * - CALENDAR WARNS, OWNER DECIDES: hallConflicts names same-day
 *   nights; nothing here blocks a creation.
 * - NEVER-CARRY: no guests, bookings, tokens, codes, host secret,
 *   deputy or door PIN ever enter a hall or its defaults.
 *
 * Composition (feature boundaries): this feature imports shared +
 * legacy shims only. The one-tap event creation composes halls +
 * events + access at the ROUTE (app level), never feature-to-feature.
 */
import { createHash } from "node:crypto";
import { z } from "@/lib/zod";
import { getDb, row, rows, nowIso, withTransaction } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { cleanText } from "@/lib/sanitize";
import { checkPhotoQuota } from "@/lib/storage-quota";
import { StorageQuotaError } from "@/lib/error-codes";
import { getEvent } from "@/lib/events";
import { getStoredVenuePhoto, getVenue, listTablesWithSeats } from "@/lib/venues";
import { validateCustomLayout } from "@/lib/shared/layout-generation";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import { resolveVenueLayout } from "@/lib/shared/venue-layout";
import {
  hallDayKey,
  layoutCapacity,
  sameDayConflicts,
  type HallDefaults,
  type HallSetupSummary,
  type HallSummary,
} from "@/lib/shared/hall-asset";
import type { HallFeature, TableSpec, VenueTheme } from "@/lib/types";

export type { HallDefaults, HallSetupSummary, HallSummary };

const themeSchema = z.object({
  bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});
const defaultsSchema = z.object({
  mealOptions: z.array(z.string().min(1).max(64)).max(8).optional(),
  mealOptionsAr: z.array(z.string().max(64)).max(8).optional(),
  doorMode: z.enum(["qr", "name-list"]).optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  pickMode: z.enum(["instant", "approval"]).optional(),
}).strict();
const PHOTO_RE = /^data:(image\/jpeg|image\/png|image\/webp);base64,.+$/;

export interface HallLayoutInput {
  layout: TableSpec[];
  features?: HallFeature[] | null;
  theme: VenueTheme;
}
export interface CreateHallInput extends HallLayoutInput {
  name: string;
  nameAr?: string | null;
  city?: string;
  photo?: string | null;
  setupName?: string;
  defaults?: HallDefaults;
  groupLabel?: string | null;
}

/** The pinned setup an event creation consumes: layout truth + the
 * hall's defaults + photo reference, resolved owner-scoped. */
export interface PinnedHallSetup {
  hallId: string;
  hallName: string;
  setupId: string;
  versionId: string;
  versionNo: number;
  layout: TableSpec[];
  features: HallFeature[] | null;
  theme: VenueTheme;
  photo: string | null;
  defaults: HallDefaults;
}

function cleanName(name: string): string {
  const clean = cleanText(name).trim().slice(0, 120);
  if (!clean) throw new Error("Give the hall a name first.");
  return clean;
}
function checkLayout(input: HallLayoutInput): void {
  if (!Array.isArray(input.layout) || input.layout.length === 0) {
    throw new Error("This hall has no tables yet — draw the map first.");
  }
  themeSchema.parse(input.theme);
  // Stored setup versions carry derived geometry (long length
  // from seats) — capacity and the drawn hall stay one truth.
  input.layout = normalizeLayoutGeometry(input.layout);
  const problems = validateCustomLayout(input.layout, input.features ?? undefined);
  if (problems.length > 0) throw new Error(`This hall cannot be drawn — ${problems[0]}`);
}
export function hallPhotoHash(photo: string): string {
  return createHash("sha256").update(photo).digest("hex");
}
/** Store a photo once, by content hash. Returns the hash, or null
 * for no photo. A non-image value is refused, never stored.
 * Storage quota (L5): a photo this account already references
 * adds no footprint; a new one is charged to the account cap
 * before it is stored. The replaced photo's bytes stay stored
 * (content-addressed, possibly shared), so no replacing credit
 * is claimed here — orphan reclamation is erasure's job today. */
async function storePhoto(
  ownerAccountId: string,
  photo: string | null | undefined,
): Promise<string | null> {
  if (!photo) return null;
  if (!PHOTO_RE.test(photo) || photo.length > 400_000) {
    throw new Error("That photo cannot be saved — use a JPEG, PNG or WebP image.");
  }
  const hash = hallPhotoHash(photo);
  const db = await getDb();
  const alreadyMine = row<{ n: number }>(await db.prepare(
    `SELECT COUNT(*) AS n FROM halls
      WHERE owner_account_id = ? AND photo_hash = ?`,
  ).get(ownerAccountId, hash));
  if ((alreadyMine?.n ?? 0) === 0) {
    const quota = await checkPhotoQuota({
      accountId: ownerAccountId, incomingBytes: photo.length,
    });
    if (!quota.ok) throw new StorageQuotaError("account");
  }
  await db.prepare(
    `INSERT OR IGNORE INTO hall_photos (hash, data_url, created_at) VALUES (?, ?, ?)`,
  ).run(hash, photo, nowIso());
  return hash;
}

async function insertVersion(
  setupId: string, versionNo: number, input: HallLayoutInput,
): Promise<string> {
  const id = newId();
  const db = await getDb();
  await db.prepare(
    `INSERT INTO hall_setup_versions
       (id, setup_id, version_no, layout_json, features_json, theme_json, capacity, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id, setupId, versionNo, JSON.stringify(input.layout),
    input.features ? JSON.stringify(input.features) : null,
    JSON.stringify(input.theme), layoutCapacity(input.layout), nowIso(),
  );
  return id;
}

export async function createHall(
  ownerAccountId: string, input: CreateHallInput,
): Promise<HallSummary> {
  checkLayout(input);
  const defaults = defaultsSchema.parse(input.defaults ?? {});
  const hallId = newId();
  const setupId = newId();
  await withTransaction(async () => {
    const photoHash = await storePhoto(ownerAccountId, input.photo);
    const db = await getDb();
    const now = nowIso();
    await db.prepare(
      `INSERT INTO halls
         (id, owner_account_id, name, name_ar, city, photo_hash, defaults_json,
          group_label, archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      hallId, ownerAccountId, cleanName(input.name),
      input.nameAr ? cleanText(input.nameAr).trim().slice(0, 120) || null : null,
      cleanText(input.city ?? "").trim().slice(0, 80), photoHash,
      JSON.stringify(defaults),
      input.groupLabel ? cleanText(input.groupLabel).trim().slice(0, 80) || null : null,
      now, now,
    );
    await db.prepare(
      `INSERT INTO hall_setups (id, hall_id, name, is_default, created_at)
       VALUES (?, ?, ?, 1, ?)`,
    ).run(setupId, hallId, cleanName(input.setupName ?? "Main setup"), now);
    await insertVersion(setupId, 1, input);
  });
  const created = await getHall(ownerAccountId, hallId);
  if (!created) throw new Error("Hall could not be saved.");
  return created;
}

interface HallRow {
  id: string; name: string; name_ar: string | null; city: string;
  photo_hash: string | null; defaults_json: string; archived: number;
  created_at: string; updated_at: string;
}
async function ownedHallRow(ownerAccountId: string, hallId: string): Promise<HallRow | null> {
  const db = await getDb();
  return row<HallRow>(await db.prepare(
    // Projection = HallRow exactly (028 columns): group_label
    // and any future heavy column never ride list/detail reads.
    `SELECT id, name, name_ar, city, photo_hash, defaults_json, archived, created_at, updated_at FROM halls WHERE id = ? AND owner_account_id = ?`,
  ).get(hallId, ownerAccountId)) ?? null;
}

type NightRow = { id: string; name: string; date: string };

/**
 * Batched setup summaries for many halls in TWO statements (setups
 * IN + versions IN), grouped in memory. The per-hall shape cost
 * 1 + setups statements per hall, sequentially, on every /home load
 * and GET /api/halls (operating-cost card, measured 11 statements
 * for 3 halls / 4 setups). Grouping preserves each hall's
 * is_default/created_at setup order and version_no version order;
 * a setup with no versions is still skipped, exactly as before.
 * hallIds are our own rows' ids (owner-scoped by the caller query),
 * bound as parameters — never interpolated values.
 */
async function setupSummariesFor(
  hallIds: string[],
): Promise<Map<string, HallSetupSummary[]>> {
  const byHall = new Map<string, HallSetupSummary[]>();
  if (hallIds.length === 0) return byHall;
  const db = await getDb();
  const marks = hallIds.map(() => "?").join(", ");
  const setups = rows<{
    id: string; hall_id: string; name: string; is_default: number;
  }>(await db.prepare(
    `SELECT id, hall_id, name, is_default FROM hall_setups
     WHERE hall_id IN (${marks})
     ORDER BY is_default DESC, created_at ASC`,
  ).all(...hallIds));
  if (setups.length === 0) return byHall;
  const setupMarks = setups.map(() => "?").join(", ");
  const versionRows = rows<{
    id: string; setup_id: string; version_no: number;
    capacity: number; created_at: string;
  }>(await db.prepare(
    `SELECT id, setup_id, version_no, capacity, created_at
     FROM hall_setup_versions
     WHERE setup_id IN (${setupMarks}) ORDER BY version_no ASC`,
  ).all(...setups.map((s) => s.id)));
  const versionsBySetup = new Map<string, HallSetupSummary["versions"]>();
  for (const v of versionRows) {
    const list = versionsBySetup.get(v.setup_id) ?? [];
    list.push({
      id: v.id, versionNo: v.version_no, capacity: v.capacity,
      createdAt: v.created_at,
    });
    versionsBySetup.set(v.setup_id, list);
  }
  for (const s of setups) {
    const versions = versionsBySetup.get(s.id) ?? [];
    if (versions.length === 0) continue;
    const list = byHall.get(s.hall_id) ?? [];
    list.push({
      id: s.id, name: s.name, isDefault: s.is_default === 1,
      latestVersion: versions[versions.length - 1], versions,
    });
    byHall.set(s.hall_id, list);
  }
  return byHall;
}

/** Batched pinned nights for many halls: ONE owner-scoped statement. */
async function nightsFor(
  ownerAccountId: string, hallIds: string[],
): Promise<Map<string, NightRow[]>> {
  const byHall = new Map<string, NightRow[]>();
  if (hallIds.length === 0) return byHall;
  const db = await getDb();
  const marks = hallIds.map(() => "?").join(", ");
  const nights = rows<NightRow & { hall_id: string }>(
    await db.prepare(
      `SELECT id, hall_id, name, date FROM events
       WHERE hall_id IN (${marks}) AND owner_account_id = ?
       ORDER BY date ASC`,
    ).all(...hallIds, ownerAccountId),
  );
  for (const n of nights) {
    const list = byHall.get(n.hall_id) ?? [];
    list.push({ id: n.id, name: n.name, date: n.date });
    byHall.set(n.hall_id, list);
  }
  return byHall;
}

function summarize(
  r: HallRow, setups: HallSetupSummary[], nights: NightRow[],
): HallSummary {
  const today = hallDayKey(nowIso());
  const past = nights.filter((n) => hallDayKey(n.date) < today);
  const next = nights.find((n) => hallDayKey(n.date) >= today) ?? null;
  let defaults: HallDefaults = {};
  try { defaults = defaultsSchema.parse(JSON.parse(r.defaults_json)); } catch { defaults = {}; }
  return {
    id: r.id, name: r.name, nameAr: r.name_ar, city: r.city,
    photoUrl: r.photo_hash
      ? `/api/halls/${r.id}/photo?v=${r.photo_hash.slice(0, 16)}` : null,
    capacity: setups[0]?.latestVersion.capacity ?? 0,
    setups, pastNights: past.length,
    nextNight: next ? { eventId: next.id, name: next.name, date: next.date } : null,
    defaults, archived: r.archived === 1,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

/**
 * The account's own halls only — born scoped, never unscoped.
 * Four statements total (halls + setups + versions + nights)
 * however many halls/setups the account has; was 1 + H*(2 + S)
 * sequential statements (operating-cost card).
 */
export async function listHalls(ownerAccountId: string): Promise<HallSummary[]> {
  const db = await getDb();
  const found = rows<HallRow>(await db.prepare(
    `SELECT id, name, name_ar, city, photo_hash, defaults_json, archived, created_at, updated_at FROM halls WHERE owner_account_id = ? AND archived = 0
     ORDER BY updated_at DESC`,
  ).all(ownerAccountId));
  if (found.length === 0) return [];
  const hallIds = found.map((r) => r.id);
  const setupsByHall = await setupSummariesFor(hallIds);
  const nightsByHall = await nightsFor(ownerAccountId, hallIds);
  return found.map((r) => summarize(
    r, setupsByHall.get(r.id) ?? [], nightsByHall.get(r.id) ?? [],
  ));
}

export async function getHall(
  ownerAccountId: string, hallId: string,
): Promise<HallSummary | null> {
  const r = await ownedHallRow(ownerAccountId, hallId);
  if (!r) return null;
  const setupsByHall = await setupSummariesFor([r.id]);
  const nightsByHall = await nightsFor(ownerAccountId, [r.id]);
  return summarize(r, setupsByHall.get(r.id) ?? [], nightsByHall.get(r.id) ?? []);
}

export async function updateHall(
  ownerAccountId: string, hallId: string,
  patch: {
    name?: string; nameAr?: string | null; city?: string;
    photo?: string | null; defaults?: HallDefaults; archived?: boolean;
  },
): Promise<HallSummary | null> {
  if (!(await ownedHallRow(ownerAccountId, hallId))) return null;
  await withTransaction(async () => {
    const db = await getDb();
    const sets: string[] = ["updated_at = ?"];
    const args: unknown[] = [nowIso()];
    if (patch.name !== undefined) { sets.push("name = ?"); args.push(cleanName(patch.name)); }
    if (patch.nameAr !== undefined) {
      sets.push("name_ar = ?");
      args.push(patch.nameAr ? cleanText(patch.nameAr).trim().slice(0, 120) || null : null);
    }
    if (patch.city !== undefined) {
      sets.push("city = ?"); args.push(cleanText(patch.city).trim().slice(0, 80));
    }
    if (patch.photo !== undefined) {
      sets.push("photo_hash = ?"); args.push(await storePhoto(ownerAccountId, patch.photo));
    }
    if (patch.defaults !== undefined) {
      sets.push("defaults_json = ?");
      args.push(JSON.stringify(defaultsSchema.parse(patch.defaults)));
    }
    if (patch.archived !== undefined) {
      sets.push("archived = ?"); args.push(patch.archived ? 1 : 0);
    }
    await db.prepare(
      `UPDATE halls SET ${sets.join(", ")} WHERE id = ? AND owner_account_id = ?`,
    ).run(...args, hallId, ownerAccountId);
  });
  return getHall(ownerAccountId, hallId);
}

/** The stored photo bytes for the owner-scoped photo route. */
export async function getHallPhoto(
  ownerAccountId: string, hallId: string,
): Promise<string | null> {
  const db = await getDb();
  const found = row<{ data_url: string }>(await db.prepare(
    `SELECT p.data_url FROM halls h JOIN hall_photos p ON p.hash = h.photo_hash
     WHERE h.id = ? AND h.owner_account_id = ?`,
  ).get(hallId, ownerAccountId));
  return found?.data_url ?? null;
}

export async function addHallSetup(
  ownerAccountId: string, hallId: string,
  input: HallLayoutInput & { name: string },
): Promise<HallSetupSummary | null> {
  const owned = await ownedHallRow(ownerAccountId, hallId);
  if (!owned) return null;
  // Archived = retired: one-tap creation refuses it, so growing its
  // setups silently would edit a hall that then answers 404.
  // Restore (updateHall archived:false) first, then edit.
  if (owned.archived === 1) {
    throw new Error("This hall is archived and cannot be edited — restore it first.");
  }
  checkLayout(input);
  const setupId = newId();
  await withTransaction(async () => {
    const db = await getDb();
    await db.prepare(
      `INSERT INTO hall_setups (id, hall_id, name, is_default, created_at)
       VALUES (?, ?, ?, 0, ?)`,
    ).run(setupId, hallId, cleanName(input.name), nowIso());
    await insertVersion(setupId, 1, input);
    await db.prepare(`UPDATE halls SET updated_at = ? WHERE id = ?`).run(nowIso(), hallId);
  });
  const hall = await getHall(ownerAccountId, hallId);
  return hall?.setups.find((s) => s.id === setupId) ?? null;
}

/**
 * Edit a setup = append a version. version_no is max+1 inside the
 * transaction; the UNIQUE(setup_id, version_no) constraint is the
 * concurrency backstop on Postgres (a racing loser retries with the
 * next number instead of overwriting). SQLite serialises writers.
 */
export async function addSetupVersion(
  ownerAccountId: string, hallId: string, setupId: string,
  input: HallLayoutInput,
): Promise<{ id: string; versionNo: number; capacity: number } | null> {
  const hall = await ownedHallRow(ownerAccountId, hallId);
  if (!hall) return null;
  if (hall.archived === 1) {
    throw new Error("This hall is archived and cannot be edited — restore it first.");
  }
  checkLayout(input);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await withTransaction(async () => {
        const db = await getDb();
        const setup = row<{ id: string }>(await db.prepare(
          `SELECT id FROM hall_setups WHERE id = ? AND hall_id = ?`,
        ).get(setupId, hallId));
        if (!setup) return null;
        const max = row<{ n: number | null }>(await db.prepare(
          `SELECT MAX(version_no) AS n FROM hall_setup_versions WHERE setup_id = ?`,
        ).get(setupId));
        const versionNo = Number(max?.n ?? 0) + 1;
        const id = await insertVersion(setupId, versionNo, input);
        await db.prepare(`UPDATE halls SET updated_at = ? WHERE id = ?`).run(nowIso(), hallId);
        return { id, versionNo, capacity: layoutCapacity(input.layout) };
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!/unique|duplicate/i.test(msg) || attempt === 4) throw err;
    }
  }
  throw new Error("Hall edit could not be saved — try again.");
}

/** Resolve the setup version a new event will pin (latest of the
 * chosen/default setup), owner-scoped. Null = not yours / missing. */
export async function resolvePinnedSetup(
  ownerAccountId: string, hallId: string, setupId?: string,
): Promise<PinnedHallSetup | null> {
  const hall = await ownedHallRow(ownerAccountId, hallId);
  if (!hall || hall.archived === 1) return null;
  const db = await getDb();
  const version = row<{
    id: string; setup_id: string; version_no: number;
    layout_json: string; features_json: string | null; theme_json: string;
  }>(await db.prepare(
    `SELECT v.id, v.setup_id, v.version_no, v.layout_json, v.features_json, v.theme_json
     FROM hall_setup_versions v JOIN hall_setups s ON s.id = v.setup_id
     WHERE s.hall_id = ? ${setupId ? "AND s.id = ?" : ""}
     ORDER BY s.is_default DESC, v.version_no DESC LIMIT 1`,
  ).get(...(setupId ? [hallId, setupId] : [hallId])));
  if (!version) return null;
  let defaults: HallDefaults = {};
  try { defaults = defaultsSchema.parse(JSON.parse(hall.defaults_json)); } catch { defaults = {}; }
  return {
    hallId, hallName: hall.name, setupId: version.setup_id,
    versionId: version.id, versionNo: version.version_no,
    layout: JSON.parse(version.layout_json) as TableSpec[],
    features: version.features_json
      ? (JSON.parse(version.features_json) as HallFeature[]) : null,
    theme: JSON.parse(version.theme_json) as VenueTheme,
    photo: await getHallPhoto(ownerAccountId, hallId),
    defaults,
  };
}

/** Same-day nights already pinned to this hall — named, warn-only. */
export async function hallConflicts(
  ownerAccountId: string, hallId: string, date: string,
): Promise<{ eventId: string; name: string; date: string }[]> {
  if (!(await ownedHallRow(ownerAccountId, hallId))) return [];
  const db = await getDb();
  const nights = rows<{ id: string; name: string; date: string }>(
    await db.prepare(
      `SELECT id, name, date FROM events
       WHERE hall_id = ? AND owner_account_id = ? AND substr(date, 1, 10) = ?`,
    ).all(hallId, ownerAccountId, hallDayKey(date)),
  );
  return sameDayConflicts(nights, date).map((n) => ({
    eventId: n.id, name: n.name, date: n.date,
  }));
}

/** Pin a created event to its hall + setup version (inside the
 * creation transaction; getDb joins the ambient tx). */
export async function pinEventToHall(
  eventId: string, hallId: string, versionId: string,
): Promise<void> {
  const db = await getDb();
  await db.prepare(
    `UPDATE events SET hall_id = ?, hall_setup_version_id = ? WHERE id = ?`,
  ).run(hallId, versionId, eventId);
}

/**
 * Save an existing event's hall as an owned asset (the shell must
 * ship with save-from-event or it is an empty promise). The layout
 * is the event's own tables (twin as it stands); seating-off events
 * save the venue design layout. The caller proves host access to
 * the event at the route; ownership lands on the account.
 */
export async function saveHallFromEvent(
  ownerAccountId: string, eventId: string, name?: string,
): Promise<HallSummary> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  if (!event.venueId) {
    throw new Error("This event has no hall to save — add a hall first.");
  }
  const venue = await getVenue(event.venueId);
  if (!venue) throw new Error("Venue not found");
  const tables = await listTablesWithSeats(eventId);
  const layout: TableSpec[] = tables.length > 0
    ? tables.map((t) => ({
        label: t.label, kind: t.kind, x: t.x, y: t.y, vip: t.vip,
        seats: t.seats.length,
        ...(t.scale !== undefined ? { scale: t.scale } : {}),
        ...(t.hPct !== undefined ? { hPct: t.hPct } : {}),
        ...(t.orient !== undefined ? { orient: t.orient } : {}),
        ...(t.accessible ? { accessible: true } : {}),
        ...(t.displayName !== undefined ? { displayName: t.displayName } : {}),
        ...(t.straight ? { straight: true } : {}),
      }))
    : resolveVenueLayout(venue);
  return createHall(ownerAccountId, {
    name: name ?? venue.name, city: venue.city,
    photo: await getStoredVenuePhoto(event.venueId),
    layout, features: venue.features, theme: venue.theme,
    defaults: {
      mealOptions: event.mealOptions, mealOptionsAr: event.mealOptionsAr,
      doorMode: event.doorMode, linkMode: event.linkMode, pickMode: event.pickMode,
    },
  });
}
