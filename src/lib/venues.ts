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
import type { Venue, VenueTheme } from "./types";

export const DEFAULT_VENUES: (Omit<Venue, "theme"> & { theme: VenueTheme })[] = [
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

export function listVenues(): Venue[] {
  ensureVenues();
  const db = getDb();
  const found = rows<Record<string, unknown>>(
    db.prepare(`SELECT * FROM venues ORDER BY name`).all(),
  );
  return found.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    city: r.city as string,
    capacity: r.capacity as number,
    layout: (r.layout as string) === "cinema" ? "cinema" : "round",
    photo: (r.photo as string) || null,
    tagline: r.tagline as string,
    theme: JSON.parse(r.theme as string) as VenueTheme,
  }));
}

export function getVenue(id: string): Venue | undefined {
  ensureVenues();
  const db = getDb();
  const found = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM venues WHERE id = ?`).get(id),
  );
  if (!found) return undefined;
  return {
    id: found.id as string,
    name: found.name as string,
    city: found.city as string,
    capacity: found.capacity as number,
    layout: (found.layout as string) === "cinema" ? "cinema" : "round",
    photo: (found.photo as string) || null,
    tagline: found.tagline as string,
    theme: JSON.parse(found.theme as string) as VenueTheme,
  };
}
