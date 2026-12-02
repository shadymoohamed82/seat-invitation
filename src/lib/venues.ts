/**
 * Venue catalogue — the venues a host can pick from.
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
import { getDb, row, rows } from "./db";
import { newId } from "./tokens";
import { validateCustomLayout } from "./custom-venue";
import type { TableSpec } from "./layout";
import type { Venue, VenueTheme } from "./types";

export const DEFAULT_VENUES: (Omit<Venue, "theme" | "layoutJson" | "isCustom"> & { theme: VenueTheme })[] = [
  {
    id: "grand-hall",
    name: "The Grand Hall",
    city: "Cairo",
    capacity: 120,
    layout: "round",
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
    capacity: 200,
    layout: "round",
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
  // The second hall shape (v1.2): cinema rows facing a stage and main
  // screen — the conference shape from the approved screen. Its map is
  // genuinely different from the round-tables halls above (rows A–H,
  // centre aisle, VIP rows at the front), which is the whole point of
  // the venue picker: the venue changes the SHAPE, not just the theme.
  {
    id: "summit-hall",
    name: "The Summit Hall",
    city: "Cairo",
    capacity: 128,
    layout: "cinema",
    photo: null,
    tagline: "Cinema rows · Main screen · Keynotes",
    theme: {
      bg: "#12151F",
      surface: "#1A1E2A",
      ink: "#F2EBD8",
      muted: "#A8AFC4",
      gold: "#D4AF37",
      goldDeep: "#B08D3C",
      burgundy: "#8E2438",
    },
  },
];

export function ensureVenues(): void {
  const db = getDb();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO venues (id, name, city, capacity, layout, photo, tagline, theme)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const v of DEFAULT_VENUES) {
    insert.run(
      v.id,
      v.name,
      v.city,
      v.capacity,
      v.layout,
      v.photo ?? "",
      v.tagline,
      JSON.stringify(v.theme),
    );
  }
  // Demo venues never carry a photo: if an older database still has the
  // hardcoded demo photos, clear them. An organizer-provided photo is
  // only ever set through setVenuePhoto() (upload route).
  db.prepare(
    `UPDATE venues SET photo = '' WHERE id IN ('grand-hall','metropolitan-ballroom','garden-terrace')`,
  ).run();
}

/** Set (or clear) the organizer-provided photo for a venue. */
export function setVenuePhoto(id: string, photo: string | null): Venue | undefined {
  const db = getDb();
  db.prepare(`UPDATE venues SET photo = ? WHERE id = ?`).run(photo ?? "", id);
  return getVenue(id);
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
  return {
    id: r.id as string,
    name: r.name as string,
    city: r.city as string,
    capacity: r.capacity as number,
    layout: (r.layout as string) === "cinema" ? "cinema" : "round",
    photo: (r.photo as string) || null,
    tagline: r.tagline as string,
    theme: JSON.parse(r.theme as string) as VenueTheme,
    layoutJson,
    isCustom: (r.is_custom as number) === 1,
  };
}

export function listVenues(): Venue[] {
  ensureVenues();
  const db = getDb();
  const found = rows<Record<string, unknown>>(
    db.prepare(`SELECT * FROM venues ORDER BY name`).all(),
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
export function listBuiltInVenues(): Venue[] {
  return listVenues().filter((v) => !v.isCustom);
}

export function getVenue(id: string): Venue | undefined {
  ensureVenues();
  const db = getDb();
  const found = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM venues WHERE id = ?`).get(id),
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
export function createCustomVenue(input: {
  name: string;
  city?: string;
  layout: TableSpec[];
  theme: VenueTheme;
  photo?: string | null;
}): Venue {
  const problems = validateCustomLayout(input.layout);
  if (problems.length > 0) {
    throw new Error(
      `This hall cannot be drawn — ${problems[0]}`,
    );
  }
  const seats = input.layout.reduce((n, t) => n + t.seats, 0);
  const id = `custom-${newId()}`;
  const db = getDb();
  db.prepare(
    `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, layout_json, is_custom)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'round', ?, 1)`,
  ).run(
    id,
    input.name,
    input.city ?? "",
    seats,
    input.photo ?? "",
    "Custom hall",
    JSON.stringify(input.theme),
    JSON.stringify(input.layout),
  );
  const created = getVenue(id);
  if (!created) throw new Error("Venue creation failed");
  return created;
}

/** Replace a custom venue's stored map (map edits, §3) + its capacity. */
export function updateCustomVenueLayout(id: string, layout: TableSpec[]): Venue {
  const problems = validateCustomLayout(layout);
  if (problems.length > 0) {
    throw new Error(
      `This hall cannot be drawn — ${problems[0]}`,
    );
  }
  const seats = layout.reduce((n, t) => n + t.seats, 0);
  const db = getDb();
  db.prepare(
    `UPDATE venues SET layout_json = ?, capacity = ? WHERE id = ? AND is_custom = 1`,
  ).run(JSON.stringify(layout), seats, id);
  const updated = getVenue(id);
  if (!updated) throw new Error("Venue not found");
  return updated;
}
