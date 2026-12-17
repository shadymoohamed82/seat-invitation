/**
 * Venue registry — the venues a host can pick from (row 3 (f),
 * feature boundaries).
 *
 * Moved verbatim from src/lib/venues.ts and renamed by job: this
 * module is the DB-backed registry of built-in + custom venues
 * (seed, lookup, custom-venue rows, photos). The old path stays as
 * a legacy re-export shim. No behaviour change in this move.
 *
 * A venue is defined by its LAYOUT (tables, stage, dance floor,
 * entrance) and its THEME (colours/fonts) — not by a photo. The demo
 * venues deliberately have NO photo: the organizer determines what his
 * venue looks like, and the build follows his request. A photo is an
 * OPTIONAL field the organizer provides when setting up the event
 * (see setVenuePhoto + the upload route); when present it is stored
 * locally, resized on upload, and rendered with next/image — never a
 * hardcoded stock photo, never an external link to any real venue.
 *
 * Each venue carries its own theme. The invitation, seat map and entry
 * card take their colours from the venue the host picked — the identity
 * follows the place, it is not fixed.
 */
import { createHash } from "node:crypto";
import { getDb, row, rows, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { hallRecord } from "@/lib/shared/hall-identity";
import { validateCustomLayout, hallTypeLayout, generateLayout, tableOverlapsDanceFloor, type HallType } from "@/lib/shared/layout-generation";
import { DEFAULT_HALL_SPEC, type HallSpec } from "@/lib/shared/venue-parsing";
import type { HallFeature, StoredLayoutKind, TableSpec } from "@/lib/types";
import { STAGE_FEATURE, ENTRANCE_FEATURE, DANCE_FLOOR_FEATURE } from "@/lib/shared/hall-geometry";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import type { Venue, VenueTheme } from "@/lib/types";

/**
 * R2-2: name/city/tagline/theme derive from the one hall-identity
 * registry (src/lib/shared/hall-identity.ts) — the seed row, the
 * i18n table and every picker card now read the same record, so a
 * hall cannot be renamed or recoloured on one surface only.
 * Capacity/layout/hallType stay here: they are layout data, not
 * identity. Ids unchanged; retired halls are not seeded.
 */
function seedVenue(
  id: string,
  capacity: number,
  hallType: string | null,
): Omit<Venue, "theme" | "layoutJson" | "isCustom"> & { theme: VenueTheme } {
  const identity = hallRecord(id)!;
  return {
    id,
    name: identity.nameEN,
    city: identity.cityEN,
    capacity,
    layout: "round",
    hallType,
    features: null,
    photo: null,
    tagline: identity.taglineEN,
    theme: identity.themeLight,
  };
}

/**
 * One hall = one map (Shady 2026-12-16): Metropolitan and Garden
 * Terrace used to resolve to the Grand Hall's exact DEMO_LAYOUT —
 * the same hall pretending to be three under different names and
 * colours. Each now carries its own generated map, seeded and
 * refreshed like the hall types: Metropolitan is fifteen square
 * tables of eight (120), Garden Terrace eight oval tables of ten
 * outdoors (80). Grand keeps the demo layout; gala/garden/banquet
 * keep their hall-type maps. No two offered halls share geometry.
 */
const BUILTIN_LAYOUT_SPECS: Record<string, HallSpec> = {
  "metropolitan-ballroom": {
    ...DEFAULT_HALL_SPEC, roundTables: 0, longTables: 0, vipTables: 0,
    squareTables: 15, seatsPerSquare: 8,
  },
  "garden-terrace": {
    ...DEFAULT_HALL_SPEC, roundTables: 0, longTables: 0, vipTables: 0,
    danceFloor: false, ovalTables: 8, seatsPerOval: 10,
  },
};

/** The distinct generated map for a built-in hall that has one. */
export function builtinVenueLayout(id: string) {
  const spec = BUILTIN_LAYOUT_SPECS[id];
  return spec ? generateLayout(spec) : null;
}

export const DEFAULT_VENUES: (Omit<Venue, "theme" | "layoutJson" | "isCustom"> & { theme: VenueTheme })[] = [
  seedVenue("grand-hall", 120, null),
  // §2c (approved): the Metropolitan label said 200 but the hall
  // draws 120 seats (12 tables of 10).
  seedVenue("metropolitan-ballroom", 120, null),
  seedVenue("garden-terrace", 80, null),
  // v2.6: the hall types as seeded venue rows — generated maps
  // stored as layout_json (see ensureVenues). v2.23: Summit/Theatre
  // retired from the options; cabaret retired 2026-12-13. Their
  // rows stay in databases that already have them; existing events
  // keep working, they are only never seeded or listed as pickable.
  seedVenue("gala-hall", 120, "gala"),
  seedVenue("garden-hall", 80, "garden"),
  seedVenue("banquet-hall", 76, "banquet"),
];

/** Canonical identity for built-in rows (R2-2, generalising the
 * v2.23 hall-type rule): the seed inserts with INSERT OR IGNORE,
 * so a database seeded earlier still holds old names/themes (Gala
 * cloned from Metropolitan, Metropolitan black-and-gold, Garden
 * Terrace pale sage). mapVenue prefers the registry record for
 * every non-custom row, so existing databases get the distinct
 * identities without a data migration and one rule everywhere
 * (H3: hall-type rows canonical, other built-ins stored — gone).
 * Custom venues are user data and are never overridden. */
/**
 * Slice H: seed ONCE per database adapter (per process in
 * production), not on every read. ensureVenues used to run its
 * 11 write statements inside every getVenue/listVenues call —
 * i.e. every invite open, dashboard load and home load paid 11
 * writes (INSERT OR IGNORE + generated-map UPDATEs + cleanups)
 * for rows that already exist, competing for the pg pool (max 2)
 * and the writer queue with real bookings. Built-in venue rows
 * are never deleted (only custom rows are), and the stale-map
 * refresh still runs on the first call after a deploy — the only
 * moment the generator can have changed. Concurrent first calls
 * share one in-flight seed; a failed seed is not cached.
 * (Same WeakSet-per-adapter pattern as db.ts migratedAdapters and
 * rate-limit's countersTableReady, so test adapter swaps re-seed.)
 */
let venuesSeeded = new WeakMap<DbAdapter, Promise<void>>();

export async function ensureVenues(): Promise<void> {
  const db = await getDb();
  let seeding = venuesSeeded.get(db);
  if (seeding) {
    // Merge fix: a seed that ran inside a rolled-back transaction
    // (or against a since-replaced database) leaves the cache
    // claiming rows that do not exist. One probe read keeps the
    // steady state at 2 reads / 0 writes instead of 11 writes.
    await seeding.catch(() => {});
    const row = await db
      .prepare(`SELECT id FROM venues WHERE id = 'grand-hall'`)
      .get()
      .catch(() => undefined);
    if (!row) {
      venuesSeeded.delete(db);
      seeding = undefined;
    }
  }
  if (!seeding) {
    seeding = seedVenues(db).catch((err) => {
      venuesSeeded.delete(db);
      throw err;
    });
    venuesSeeded.set(db, seeding);
  }
  return seeding;
}

/** Test seam: simulate a fresh process/deploy so the seed refresh
 * (stale hall-type maps, legacy photo cleanup) runs again. */
export function __resetVenueSeedForTests(): void {
  venuesSeeded = new WeakMap();
}

async function seedVenues(db: DbAdapter): Promise<void> {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  );
  for (const v of DEFAULT_VENUES) {
    // v2.6 (P0-5): the four hall types are seeded with their generated
    // map + feature geometry, so "Gala — 120" is one tap and the map
    // is a real venue row, not a picker-only drawing. The generator
    // runs here (and is proved by tests/hall-types.test.ts), so a
    // failing layout can never be seeded.
    let layoutJson: TableSpec[] | null = null;
    let features: import("@/lib/types").HallFeature[] | null = null;
    const builtin = builtinVenueLayout(v.id);
    if (v.hallType) {
      const generated = hallTypeLayout(v.hallType as HallType);
      layoutJson = generated.tables;
      features = generated.features;
    } else if (builtin) {
      layoutJson = builtin.tables;
      features = builtin.features;
    }
    await insert.run(
      v.id,
      v.name,
      v.city,
      v.capacity,
      v.layout,
      v.photo ?? "",
      v.tagline,
      JSON.stringify(v.theme),
      layoutJson ? JSON.stringify(layoutJson) : null,
      features ? JSON.stringify(features) : null,
      v.hallType,
    );
    // v2.6 (live fix): hall-type rows are GENERATED, never user-edited
    // — so the seed refreshes their stored map every time it runs.
    // INSERT OR IGNORE alone left a stale map behind: the first v2.6
    // deploy seeded the banquet row with its head table at y 13, and
    // the fixed generator (y 17) never reached the live row, so
    // creating a banquet event kept failing 400 on the OLD layout
    // while every test passed on the NEW generator. Custom rows
    // (hall_type NULL) are never touched here.
    if ((v.hallType || builtin) && layoutJson) {
      const seats = layoutJson.reduce((n, t) => n + t.seats, 0);
      await db.prepare(
        `UPDATE venues SET layout_json = ?, features_json = ?, capacity = ?
         WHERE id = ? AND is_custom = 0`,
      ).run(
        JSON.stringify(layoutJson),
        features ? JSON.stringify(features) : null,
        seats,
        v.id,
      );
    }
  }
  // Demo venues never carry a hardcoded photo: if an older database
  // still has one, clear it — BUT only a legacy value, never a host
  // upload. A host upload is stored by setVenuePhoto() (upload route)
  // as a data URL (`data:image/...;base64,...`); the old hardcoded
  // demo photos were legacy `/venues/...` file paths / external URLs
  // / bare strings, never data URLs. The previous blanket
  // `SET photo = ''` ran on EVERY getVenue() call — including
  // setVenuePhoto()'s own read-back — so an upload to grand-hall /
  // metropolitan-ballroom / garden-terrace was wiped in the same
  // request that stored it (POST answered 201 with {photo:null}).
  // The narrowed predicate keeps the one-time cleanup intent for a
  // database restored from a pre-clear backup while making it
  // impossible for a read to wipe a host's upload. New rows are
  // seeded with photo '' above, so nothing here can re-seed a photo.
  await db.prepare(
    `UPDATE venues SET photo = '' WHERE id IN ('grand-hall','metropolitan-ballroom','garden-terrace') AND photo NOT LIKE 'data:image/%'`,
  ).run();
  // §2c (approved): the Metropolitan row was seeded with capacity
  // 200 while its round layout draws 120 seats. INSERT OR IGNORE
  // above never heals a stale row (the v2.6 hall-type lesson), so
  // refresh the capacity here — built-in rows are never user-edited,
  // and a custom venue is a different row.
  await db.prepare(
    `UPDATE venues SET capacity = 120 WHERE id = 'metropolitan-ballroom' AND is_custom = 0`,
  ).run();
}

/** Set (or clear) the organizer-provided photo for a venue. */
export async function setVenuePhoto(id: string, photo: string | null): Promise<Venue | undefined> {
  const db = await getDb();
  await db.prepare(`UPDATE venues SET photo = ? WHERE id = ?`).run(photo ?? "", id);
  return getVenue(id);
}

/**
 * S-15 (S2): the venue photo as a cacheable URL, not a data URL.
 *
 * The photo is STORED as a data URL on the venue row (~270 kB) and
 * mapVenue used to hand that whole string to every caller — so the
 * dashboard/invite full payload carried it, and the 3 s poller
 * re-downloaded it on every version-change reload (~250–280 kB gzip
 * per reload). The Venue a caller sees now carries the photo route
 * instead: `/api/venues/<id>/photo?v=<hash>` — a ~60-byte string.
 * The browser fetches the bytes once (the route answers immutable,
 * max-age 1 year) and the payload stays ~79 kB raw.
 *
 * Cache invalidation is the hash: it is the first 16 hex chars of
 * the SHA-256 of the stored data URL, so a changed photo is a
 * different URL and the old one is never re-served stale. A legacy
 * /venues/ file photo is already a URL and passes through unchanged
 * (and DELETE's isLocalFilePhoto check still sees it). Storage is
 * untouched — only the VIEW of the photo changed; getStoredVenuePhoto
 * below still reads the raw data URL for the route to serve.
 */
/** Version hash of a stored photo (first 16 hex of its SHA-256) —
 * the cache-buster in the photo URL and the ETag of the photo route.
 * A changed photo is a different hash, so a cached copy can never
 * be served stale under a new URL. */
export function photoVersionHash(photo: string): string {
  return createHash("sha256").update(photo).digest("hex").slice(0, 16);
}

/**
 * S-15 (S2) — edge case (Shady's execution bar: no happy path
 * only): a stored photo that is NOT a servable image must never
 * reach the UI as a broken image. Uploads are validated (jpeg/png/
 * webp, 2 MB), so this can only come from a corrupt row — but the
 * read path is the defence in depth, the same principle as
 * mapVenue's layout_json validation below: a corrupt stored photo
 * maps to null and the venue simply shows without a photo (every
 * consumer already guards `venue.photo &&`). The photo route's
 * serving gate uses this same pattern.
 */
export const SERVABLE_PHOTO_DATA_URL =
  /^data:(image\/jpeg|image\/png|image\/webp);base64,(.+)$/;

export function venuePhotoUrl(venueId: string, photo: string | null): string | null {
  if (!photo) return null;
  if (photo.startsWith("data:")) {
    if (!SERVABLE_PHOTO_DATA_URL.test(photo)) return null;
    return `/api/venues/${venueId}/photo?v=${photoVersionHash(photo)}`;
  }
  // Object-stored photo (slice C, flag-off pilot): same cacheable
  // photo-route URL; the route proxies the bytes from R2.
  if (/^r2:photos\/[0-9a-f]{64}\.(jpg|png|webp)$/.test(photo)) {
    return `/api/venues/${venueId}/photo?v=${photoVersionHash(photo)}`;
  }
  // Legacy /venues/ file photos and absolute URLs pass through —
  // anything else (a bare garbage string) is not a photo at all.
  if (photo.startsWith("/") || photo.startsWith("http://") || photo.startsWith("https://")) {
    return photo;
  }
  return null;
}

/** The photo exactly as stored on the venue row (raw data URL, or a
 * legacy /venues/ path, or null) — for the photo route, which serves
 * the bytes. Everything else should use the Venue's photo URL. */
export async function getStoredVenuePhoto(id: string): Promise<string | null> {
  const db = await getDb();
  const found = row<{ photo: string | null }>(
    await db.prepare(`SELECT photo FROM venues WHERE id = ?`).get(id),
  );
  return (found?.photo as string) || null;
}

/** Map one venues row onto a Venue — layout_json is parsed (and
 * validated) here, so a corrupt stored layout can never reach the
 * booking engine as tables. */
function mapVenue(r: Record<string, unknown>): Venue {
  let layoutJson: TableSpec[] | null = null;
  const raw = r.layout_json as string | null;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) layoutJson = parsed as TableSpec[];
    } catch {
      layoutJson = null;
    }
  }
  let features: import("@/lib/types").HallFeature[] | null = null;
  const rawFeatures = r.features_json as string | null;
  if (rawFeatures) {
    try {
      const parsed: unknown = JSON.parse(rawFeatures);
      if (Array.isArray(parsed)) features = parsed as import("@/lib/types").HallFeature[];
    } catch {
      features = null;
    }
  }
  const isCustom = (r.is_custom as number) === 1;
  const identity = isCustom ? undefined : hallRecord(r.id as string);
  // Capacity derives from the layout; the column is only a cache.
  return {
    id: r.id as string,
    name: identity?.nameEN ?? (r.name as string),
    city: identity?.cityEN ?? (r.city as string),
    capacity: layoutJson ? layoutJson.reduce((n, t) => n + t.seats, 0) : (r.capacity as number),
    layout: ((r.layout as string) === "cinema" ? "cinema" : "round") as StoredLayoutKind,
    hallType: (r.hall_type as string | null) ?? null,
    features,
    // S-15: a stored data-URL photo is served as the photo-route URL
    // (see venuePhotoUrl) — the ~270 kB string never rides a payload.
    photo: venuePhotoUrl(r.id as string, (r.photo as string) || null),
    tagline: identity?.taglineEN ?? (r.tagline as string),
    theme: identity?.themeLight ?? (JSON.parse(r.theme as string) as VenueTheme),
    layoutJson,
    isCustom,
  };
}

export async function listVenues(): Promise<Venue[]> {
  await ensureVenues();
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM venues ORDER BY name`).all(),
  );
  return found.map(mapVenue);
}

/**
 * The picker list (v2.4.1, item 4): built-in halls ONLY. Custom
 * venues are reachable only via Duplicate until host accounts exist —
 * they must never reach the new-event form, not even as a prop (the
 * RSC payload would carry their names, and the main picker would
 * render them as selectable cards). `listVenues()` above still
 * returns everything for the flows that need it (Duplicate, the
 * event's own venue lookup).
 */
export async function listBuiltInVenues(): Promise<Venue[]> {
  return (await listVenues()).filter(
    (v) => !v.isCustom && !RETIRED_VENUE_IDS.includes(v.id),
  );
}

/**
 * Phase 3 (M1): `id` may be null — an Event with no venue
 * (venueId null) has no venue row to find, and the lookup answers
 * undefined, exactly as for an unknown id. Every caller already
 * handles an undefined venue (the GET /api/events/[id] read path
 * tolerates a missing venue row); no behaviour changes for seated
 * events, whose venueId is always a string.
 */
export async function getVenue(id: string | null | undefined): Promise<Venue | undefined> {
  if (id == null) return undefined;
  await ensureVenues();
  const db = await getDb();
  const found = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM venues WHERE id = ?`).get(id),
  );
  if (!found) return undefined;
  return mapVenue(found);
}

/**
 * Create a host-described venue (v2.3): a real venue row, reusable by
 * later events ("Saved halls") and carried free by Duplicate. The
 * layout is validated server-side with checkLayout — never trust the
 * client's coordinates — and the photo rides on the existing column
 * (a data URL stored in the database, so it survives on hosted; see
 * photo-storage.ts). Returns the new venue.
 */
export async function createCustomVenue(input: {
  name: string;
  city?: string;
  layout: TableSpec[];
  theme: VenueTheme;
  photo?: string | null;
  /**
   * v2.24: the feature list the twin draws (stage / entrance /
   * dance floor / screen / auction area) — built by the client from
   * the spec + the finished tables (featuresForLayout), so the live
   * map shows what the host approved. Without it the venue falls
   * back to the old rule (stage + entrance + a dance floor whenever
   * no table covers it) — which is how a dance floor the host
   * turned off used to reappear on the live map. The list is
   * validated against the layout, like the layout itself: a feature
   * a table sits on is refused, never stored.
   */
  features?: import("@/lib/types").HallFeature[] | null;
}): Promise<Venue> {
  input = { ...input, layout: normalizeLayoutGeometry(input.layout) };
  const problems = validateCustomLayout(
    input.layout,
    input.features !== undefined && input.features !== null
      ? input.features
      : undefined,
  );
  if (problems.length > 0) {
    throw new Error(
      `This hall cannot be drawn — ${problems[0]}`,
    );
  }
  const seats = input.layout.reduce((n, t) => n + t.seats, 0);
  const id = `custom-${newId()}`;
  const db = await getDb();
  // v2.24: features persist as features_json (null = not supplied —
  // the old fallback rule stands). The stored list is what the live
  // map reads (SeatMap's `features` prop), so preview and live agree.
  const features =
    input.features !== undefined && input.features !== null
      ? input.features
      : [
          STAGE_FEATURE,
          ENTRANCE_FEATURE,
          ...(input.layout.some((t) => tableOverlapsDanceFloor(t))
            ? []
            : [DANCE_FLOOR_FEATURE]),
        ];
  await db.prepare(
    `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, layout_json, features_json, is_custom)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'round', ?, ?, 1)`,
  ).run(
    id,
    input.name,
    input.city ?? "",
    seats,
    input.photo ?? "",
    "Custom hall",
    JSON.stringify(input.theme),
    JSON.stringify(input.layout),
    JSON.stringify(features),
  );
  const created = await getVenue(id);
  if (!created) throw new Error("Venue creation failed");
  return created;
}

/** Copy-on-write clone (Step 9 item 7 fix): copy a custom venue row
 * under a fresh id, field for field — same name, city, capacity,
 * photo (raw data URL), tagline, theme, layout, stored layout,
 * features and hall type. The caller repoints ONE event at the clone
 * and mutates the clone, so the other events on the original row
 * never see the edit. Must be called inside the edit's transaction
 * (getDb joins the ambient tx), together with the repoint and the
 * layout update — a concurrent edit cannot interleave between the
 * share-count and the clone. Only ever called for a custom row (the
 * caller refuses built-in venues before it gets here); a non-custom
 * id throws. */
export async function cloneCustomVenue(id: string): Promise<Venue> {
  const db = await getDb();
  const current = row<Record<string, unknown>>(
    await db.prepare(`SELECT id FROM venues WHERE id = ? AND is_custom = 1`).get(id),
  );
  if (!current) throw new Error("Venue not found");
  return cloneVenueRow(id);
}

/**
 * Copy-on-write clone for a photo change (ATLAS W2-05): like
 * cloneCustomVenue, but the source may be a BUILT-IN hall too.
 * Built-ins are shared rows (the demo and every host who picked
 * "grand-hall" read the same row), so a host's photo must never be
 * written onto the shared row — the caller clones, repoints only
 * their event at the clone, and writes the photo there. Field for
 * field identical (name/city/capacity/photo/tagline/theme/layout/
 * stored layout/features/hall type); the clone is always custom.
 * Call inside the caller's transaction with the repoint.
 */
export async function cloneVenueRow(id: string): Promise<Venue> {
  const db = await getDb();
  const current = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM venues WHERE id = ?`).get(id),
  );
  if (!current) throw new Error("Venue not found");
  const cloneId = `custom-${newId()}`;
  await db.prepare(
    `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, layout_json, features_json, hall_type, is_custom)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  ).run(
    cloneId,
    current.name as string,
    current.city as string,
    current.capacity as number,
    current.photo as string,
    current.tagline as string,
    current.theme as string,
    current.layout as string,
    current.layout_json as string | null,
    current.features_json as string | null,
    current.hall_type as string | null,
  );
  const created = await getVenue(cloneId);
  if (!created) throw new Error("Venue clone failed");
  return created;
}

/** Replace a custom venue's stored map (map edits, §3) + its capacity.
 * The stored feature list re-validates the edited layout (v2.24): a
 * map edit that moves a table onto the venue's screen or auction area
 * is refused, like a table on the stage — the gate checks what the
 * guest will see, not the default features. A venue with no stored
 * features keeps the default gate. */
export async function updateCustomVenueLayout(id: string, layout: TableSpec[]): Promise<Venue> {
  layout = normalizeLayoutGeometry(layout);
  const current = await getVenue(id);
  const storedFeatures =
    current?.features && current.features.length > 0
      ? current.features
      : undefined;
  // The dance floor follows the TABLES, not the stored list: an edit
  // that moves a table onto the floor hides the floor (the old
  // behaviour), it does not refuse the edit. The other stored
  // features (screen, auction area, stage, entrance) still gate the
  // edit — a table dragged onto the screen is refused.
  const gateFeatures =
    storedFeatures !== undefined &&
    storedFeatures.some((f) => f.label === "DANCE FLOOR") &&
    layout.some((t) => tableOverlapsDanceFloor(t))
      ? storedFeatures.filter((f) => f.label !== "DANCE FLOOR")
      : storedFeatures;
  const problems = validateCustomLayout(layout, gateFeatures);
  if (problems.length > 0) {
    throw new Error(
      `This hall cannot be drawn — ${problems[0]}`,
    );
  }
  const seats = layout.reduce((n, t) => n + t.seats, 0);
  const db = await getDb();
  // The stored features follow the edit: a dance floor a table now
  // covers leaves features_json (the live map would otherwise draw
  // the floor under the table). The other features are unchanged.
  if (storedFeatures !== undefined) {
    const covered = layout.some((t) => tableOverlapsDanceFloor(t));
    const nextFeatures = covered
      ? storedFeatures.filter((f) => f.label !== "DANCE FLOOR")
      : storedFeatures;
    await db.prepare(
      `UPDATE venues SET layout_json = ?, features_json = ?, capacity = ? WHERE id = ? AND is_custom = 1`,
    ).run(JSON.stringify(layout), JSON.stringify(nextFeatures), seats, id);
  } else {
    await db.prepare(
      `UPDATE venues SET layout_json = ?, capacity = ? WHERE id = ? AND is_custom = 1`,
    ).run(JSON.stringify(layout), seats, id);
  }
  const updated = await getVenue(id);
  if (!updated) throw new Error("Venue not found");
  return updated;
}
