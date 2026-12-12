/**
 * Demo + legacy hall layouts (row 3, feature boundaries, (b) partial).
 *
 * Moved verbatim from src/lib/layout.ts. The layout DATA is
 * seating-owned, but it lives in SHARED, not behind the seating
 * barrel: a client module (new-event/newEventDerived.ts, used by the
 * client NewEventForm) needs the layouts by value, and a leaf a
 * client component needs lives in shared, never behind a server
 * barrel (1d lesson — the barrel also carries db code, which breaks
 * the client build with "Can't resolve 'pg'"). The seating index
 * re-exports these names, so server callers have one public surface
 * (templates precedent). The geometry (pixel helpers, row constants,
 * checkLayout) stays in layout.ts until Builder 3 moves it with
 * SeatMap. What moved here:
 * - DEMO_LAYOUT — the demo hall every new round-tables event is
 *   created with (and what the v1 repair re-applies).
 * - LEGACY_CINEMA_LAYOUT + LAYOUTS — the retired cinema-rows shape
 *   and the shape map (round only, v2.23).
 * - LEGACY_DEMO_LAYOUT + isLegacyLayout — the v1 layout and its
 *   signature test, for the repair job (db.ts takes them as a
 *   parameter now — shared must never import seating, D-FB10).
 *
 * The row geometry (LEGACY_ROW_LABELS / LEGACY_ROW_SEATS /
 * LEGACY_ROW_Y) stays in layout.ts: it is pixel geometry, not
 * layout data, and moves with SeatMap. This file imports it from
 * shared (a feature importing shared is the normal direction);
 * Builder 3 re-points that import when layout.ts moves.
 */
import { LEGACY_ROW_LABELS, LEGACY_ROW_SEATS, LEGACY_ROW_Y } from "@/lib/shared/hall-geometry";
import type { LayoutKind, TableSpec } from "@/lib/types";

/** The demo hall layout every new round-tables event is created with. */
export const DEMO_LAYOUT: TableSpec[] = [
  { label: "T-01", kind: "round", x: 37, y: 20, vip: true, seats: 10 },
  { label: "T-02", kind: "round", x: 63, y: 20, vip: true, seats: 10 },
  { label: "T-03", kind: "round", x: 24, y: 42, vip: false, seats: 10 },
  { label: "T-04", kind: "round", x: 24, y: 61, vip: false, seats: 10 },
  { label: "T-05", kind: "round", x: 24, y: 80, vip: false, seats: 10 },
  { label: "T-06", kind: "round", x: 76, y: 42, vip: false, seats: 10 },
  { label: "T-07", kind: "round", x: 76, y: 61, vip: false, seats: 10 },
  { label: "T-08", kind: "round", x: 76, y: 80, vip: false, seats: 10 },
  { label: "T-09", kind: "long", x: 6.5, y: 61, vip: false, seats: 20 },
  { label: "T-10", kind: "long", x: 93.5, y: 61, vip: false, seats: 20 },
];

/**
 * Legacy rows (v1.2) — the retired cinema-rows shape, kept ONLY so
 * an existing cinema event can be duplicated: duplicating rebuilds
 * the new event's tables from its venue's stored layout, and the
 * venue row for a pre-retirement cinema hall carries no layout_json.
 * Nothing offers this shape, nothing new is created from it except
 * a duplicate of an event that already has it. Rows A–H face a
 * stage with a main screen, a centre aisle, VIP rows A–B at the
 * front.
 *
 * Geometry: each row is an arc of 16 seats — 8 on the left of the aisle
 * (x 8–44) and 8 on the right (x 56–92), so the centre aisle (x 46–54)
 * stays empty. The arc sags toward the stage: the centre seats sit
 * ROW_SAG_PCT higher (closer to the stage) than the edge seats, the
 * way real cinema rows curve. Rows are 9.5% apart; a row's footprint is
 * ~5% tall, so neighbouring rows never touch. Row labels sit at the far
 * left (x ≈ 2%), clear of the first seat (x 8%).
 */
export const LEGACY_CINEMA_LAYOUT: TableSpec[] = LEGACY_ROW_LABELS.map((label, i) => ({
  label,
  kind: "row",
  x: 50,
  y: LEGACY_ROW_Y[i],
  vip: i < 2, // rows A–B are the VIP rows, nearest the stage
  seats: LEGACY_ROW_SEATS,
}));

/** The shapes a new event can pick — round tables only (v2.23). */
export const LAYOUTS: Record<LayoutKind, TableSpec[]> = {
  round: DEMO_LAYOUT,
};

/**
 * The v1 layout — kept ONLY so databases created by v1 can be detected
 * and repaired (`repairLegacyHallLayouts` in db.ts). Never use it to
 * create a new event.
 */
export const LEGACY_DEMO_LAYOUT: TableSpec[] = [
  { label: "T-01", kind: "round", x: 30, y: 18, vip: true, seats: 10 },
  { label: "T-02", kind: "round", x: 70, y: 18, vip: true, seats: 10 },
  { label: "T-03", kind: "round", x: 18, y: 38, vip: false, seats: 10 },
  { label: "T-04", kind: "round", x: 18, y: 58, vip: false, seats: 10 },
  { label: "T-05", kind: "round", x: 18, y: 78, vip: false, seats: 10 },
  { label: "T-06", kind: "round", x: 82, y: 38, vip: false, seats: 10 },
  { label: "T-07", kind: "round", x: 82, y: 58, vip: false, seats: 10 },
  { label: "T-08", kind: "round", x: 82, y: 78, vip: false, seats: 10 },
  { label: "T-09", kind: "long", x: 5, y: 58, vip: false, seats: 20 },
  { label: "T-10", kind: "long", x: 95, y: 58, vip: false, seats: 20 },
];

/**
 * A v1 database is recognised by its long tables: in v1 they sat at the
 * far edges (x=5 / x=95). Any event whose tables match that signature
 * gets the corrected coordinates — matched by label, so seats, guests
 * and bookings (attached to table ids) are untouched.
 */
export function isLegacyLayout(
  tables: Array<{ label: string; kind: string; x: number; y: number }>,
): boolean {
  const byLabel = new Map(tables.map((t) => [t.label, t]));
  const t09 = byLabel.get("T-09");
  const t10 = byLabel.get("T-10");
  return (
    tables.length === 10 &&
    t09?.kind === "long" &&
    t10?.kind === "long" &&
    t09.x === 5 &&
    t10.x === 95
  );
}
