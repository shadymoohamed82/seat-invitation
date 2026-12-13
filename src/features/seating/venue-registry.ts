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
import { getDb, row, rows } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { validateCustomLayout, hallTypeLayout, tableOverlapsDanceFloor, type HallType } from "@/lib/shared/layout-generation";
import type { HallFeature, StoredLayoutKind, TableSpec } from "@/lib/types";
import { STAGE_FEATURE, ENTRANCE_FEATURE, DANCE_FLOOR_FEATURE } from "@/lib/shared/hall-geometry";
import type { Venue, VenueTheme } from "@/lib/types";

export const DEFAULT_VENUES: (Omit<Venue, "theme" | "layoutJson" | "isCustom"> & { theme: VenueTheme })[] = [
  {
    id: "grand-hall",
    name: "The Grand Hall",
    city: "Cairo",
    capacity: 120,
    layout: "round",
    hallType: null,
    features: null,
    photo: null,
    tagline: "Round tables · Wooden dance floor · White drapery",
    theme: {
      bg: "#FAF6EF",
      surface: "#FFFDF8",
      ink: "#3B2A1E",
      muted: "#6B543F",
      gold: "#C9A227",
      goldDeep: "#B08D3C",
      burgundy: "#6D1A2D",
    },
  },
  {
    id: "metropolitan-ballroom",
    name: "Metropolitan Ballroom",
    city: "Cairo",
    // §2c (approved): the label said 200 but the hall draws 120
    // seats (the round layout: 12 tables of 10) — a host counting
    // heads for the caterer was promised 80 seats that do not exist.
    capacity: 120,
    layout: "round",
    hallType: null,
    features: null,
    photo: null,
    tagline: "Black & gold · Chandeliers · Gala",
    theme: {
      bg: "#14100D",
      surface: "#1E1813",
      ink: "#F5EEDD",
      muted: "#B9A888",
      gold: "#D4AF37",
      goldDeep: "#B08D3C",
      burgundy: "#8E2438",
    },
  },
  {
    id: "garden-terrace",
    name: "The Garden Terrace",
    city: "Cairo",
    capacity: 80,
    layout: "round",
    hallType: null,
    features: null,
    photo: null,
    tagline: "Outdoor · Evening · String lights",
    theme: {
      bg: "#EFF2E9",
      surface: "#FBFCF7",
      ink: "#2F4636",
      muted: "#5C7263",
      gold: "#C9A227",
      goldDeep: "#A8852F",
      burgundy: "#6D1A2D",
    },
  },
  // v2.6 (P0-5 + P2-6): the four hall types as seeded venue
  // rows — "Gala — 120" is one tap. Their maps are generated (see
  // hall-types.ts) and stored as layout_json, so createEvent draws
  // them exactly like a custom hall; the hall_type drives the
  // segment-correct defaults at creation (see HALL_TYPE_DEFAULTS).
  // v2.23: the Summit Hall (cinema rows) and the Theatre Hall
  // (300 straight rows) were retired from the options — Shady does
  // not target cinema or big-theatre people. Their rows stay in
  // databases that already have them (see RETIRED_VENUE_IDS), and
  // existing events on them keep working; they are only never
  // seeded for a new database and never listed as pickable.
  {
    id: "gala-hall",
    name: "Charity Gala",
    city: "Cairo",
    capacity: 120,
    layout: "round",
    hallType: "gala",
    features: null,
    photo: null,
    tagline: "Gala — sponsors at the front, auction at the side",
    theme: {
      bg: "#14100D",
      surface: "#1E1813",
      ink: "#F5EEDD",
      muted: "#B9A888",
      gold: "#D4AF37",
      goldDeep: "#B08D3C",
      burgundy: "#8E2438",
    },
  },
  {
    id: "cabaret-hall",
    name: "Cabaret Hall",
    city: "Cairo",
    capacity: 100,
    layout: "round",
    hallType: "cabaret",
    features: null,
    photo: null,
    tagline: "Cabaret — every table faces the stage",
    theme: {
      // v2.23 Scope 3: deep wine/plum dark — the Gala is black+gold,
      // the Cabaret is plum. (Was #1A1210, a near-clone of the Gala.)
      bg: "#231019",
      surface: "#301724",
      ink: "#F7EDE9",
      muted: "#C9A99B",
      gold: "#D4AF37",
      goldDeep: "#B08D3C",
      burgundy: "#8E2438",
    },
  },
  {
    id: "garden-hall",
    name: "Garden Hall",
    city: "Cairo",
    capacity: 80,
    layout: "round",
    hallType: "garden",
    features: null,
    photo: null,
    tagline: "Garden — clusters under the trees, paths between",
    theme: {
      // v2.23 Scope 3: deeper sage than the Garden Terrace (#EFF2E9)
      // — this hall is its own place, not the Terrace's twin.
      bg: "#E6EBDD",
      surface: "#F2F5EC",
      ink: "#24402E",
      muted: "#54705C",
      gold: "#C9A227",
      goldDeep: "#A8852F",
      burgundy: "#6D1A2D",
    },
  },
  {
    id: "banquet-hall",
    name: "Banquet Hall",
    city: "Cairo",
    capacity: 76,
    layout: "round",
    hallType: "banquet",
    features: null,
    photo: null,
    tagline: "Banquet — long tables, head table at the front",
    theme: {
      // v2.23 Scope 3: warm champagne-cream — the Grand Hall is a
      // cooler ivory (#FAF6EF); the Banquet is visibly warmer.
      bg: "#F3EAD6",
      surface: "#FAF4E6",
      ink: "#3B2A1E",
      muted: "#6B543F",
      gold: "#C9A227",
      goldDeep: "#B08D3C",
      burgundy: "#6D1A2D",
    },
  },
];

/** Canonical themes for the hall types (v2.23, Scope 3). The seed
 * inserts with INSERT OR IGNORE, so a database seeded before v2.23
 * still holds the old cloned themes for these rows (Gala ==
 * Metropolitan, Banquet == Grand Hall). mapVenue prefers this table
 * for hall-type rows, so existing databases get the distinct themes
 * without a data migration. Built-in non-hall venues and custom
 * venues (whose theme is user data) are never overridden. */
const HALL_TYPE_THEMES: Record<string, VenueTheme> = Object.fromEntries(
  DEFAULT_VENUES.filter((v) => v.hallType).map((v) => [v.id, v.theme]),
);

export async function ensureVenues(): Promise<void> {
  const db = await getDb();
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
    if (v.hallType) {
      const generated = hallTypeLayout(v.hallType as HallType);
      layoutJson = generated.tables;
      features = generated.features;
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
    if (v.hallType && layoutJson) {
      const seats = layoutJson.reduce((n, t) => n + t.seats, 0);
      await db.prepare(
        `UPDATE venues SET layout_json = ?, features_json = ?, capacity = ?
         WHERE id = ? AND hall_type IS NOT NULL`,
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
  // v2.23 Scope 3: hall-type rows take the canonical theme above,
  // not the theme stored when they were seeded (see HALL_TYPE_THEMES).
  const canonicalTheme =
    (r.hall_type as string | null) != null
      ? HALL_TYPE_THEMES[r.id as string]
      : undefined;
  return {
    id: r.id as string,
    name: r.name as string,
    city: r.city as string,
    capacity: r.capacity as number,
    layout: ((r.layout as string) === "cinema" ? "cinema" : "round") as StoredLayoutKind,
    hallType: (r.hall_type as string | null) ?? null,
    features,
    // S-15: a stored data-URL photo is served as the photo-route URL
    // (see venuePhotoUrl) — the ~270 kB string never rides a payload.
    photo: venuePhotoUrl(r.id as string, (r.photo as string) || null),
    tagline: r.tagline as string,
    theme: canonicalTheme ?? (JSON.parse(r.theme as string) as VenueTheme),
    layoutJson,
    isCustom: (r.is_custom as number) === 1,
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
