/**
 * Layout generation — preview/spec round-trip: layoutTablesToPreview,
 * tablesToSpec, nextFreeSlot.
 * Split verbatim from layout-generation.ts; public API on the barrel.
 */
import type { HallSpec } from "./venue-parsing";
import type { HallFeature, TableSpec } from "@/lib/types";
import { COLUMN_X, MAX_ROUND_TABLES, columnsFor, gridTableScale, roundHalfHeightPct, rowYs, tableOverlapsDanceFloor } from "./layout-generation-geometry";

/** A generated (or edited) layout as preview tables with all seats
 * FREE — what the picker and the review screen draw. */
export function layoutTablesToPreview(layout: TableSpec[]): import("../types").TableWithSeats[] {
  return layout.map((spec) => ({
    id: `preview-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    // v2.6 UI (picker fix): the preview is the map the host judges
    // the hall by - it must carry the spec's orientation, height,
    // accessibility and display name. Dropping `orient` made every
    // horizontal banquet table render as a vertical bar stacked on
    // the stage (caught on the picker screenshot, 2026-12-03).
    orient: spec.orient,
    hPct: spec.hPct,
    // The compact scale is geometry, not decoration: dropping it
    // drew every dense hall (17-30 tables at 0.8/0.7) full-size in
    // the picker/editor/hall-view preview while the live map and
    // 3D twin drew it compact — two different halls. Straight
    // rows likewise: the preview must draw the sag-free row the
    // gate proved, not the arc.
    scale: spec.scale,
    straight: spec.straight,
    accessible: spec.accessible,
    displayName: spec.displayName,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `preview-${spec.label}-${i + 1}`,
      tableId: `preview-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/**
 * Derive a HallSpec back from a table list (the Settings editor's
 * "Reset" needs a spec to re-generate from).
 *
 * Fidelity contract (twin/vision proof round): Reset must redraw
 * the hall the host REQUESTED, not merely a hall that looks like
 * the drawn one. So mixed round sizes come back as tableGroups
 * (run-length, reading order — homogenising to the first size
 * silently dropped seats), a head table comes back as a head
 * table (not a side long table), and when the caller passes the
 * venue's stored features, the dance floor / stage / screen /
 * auction / entrance choices come from that record — a declined
 * dance floor stays declined even though the centre is clear.
 * Without features (legacy venues) the dance floor is inferred
 * from the tables, as before. Known loss, by design of the spec
 * shape: mixed long/square/oval sizes have no group field and
 * redraw at the first size (pinned in tests/twin-vision-proof).
 */
export function tablesToSpec(
  tables: TableSpec[],
  features?: HallFeature[] | null,
): import("./venue-parsing").HallSpec {
  const byLabel = (a: TableSpec, b: TableSpec) =>
    a.label.localeCompare(b.label, undefined, { numeric: true });
  const rounds = tables.filter((t) => t.kind === "round").sort(byLabel);
  const squares = tables.filter((t) => t.kind === "square");
  const ovals = tables.filter((t) => t.kind === "oval");
  // The generator's head table is the one named long table lying
  // across the front; a bottom horizontal long (9-16 rounds) sits
  // at the back and is never mistaken for it.
  const head = tables.find(
    (t) =>
      t.kind === "long" &&
      t.displayName === "Head Table" &&
      t.orient === "h" &&
      t.x >= 40 && t.x <= 60 && t.y < 30,
  );
  const longs = tables.filter((t) => t.kind === "long" && t !== head);
  const danceFloor = features
    ? features.some((f) => f.label === "DANCE FLOOR")
    : !tables.some((t) => tableOverlapsDanceFloor(t));
  // v2.28: the clearing inference runs on GRID tables (round +
  // square + oval — a square in the middle column covers the floor
  // just like a round one), and the probe uses the oval footprint
  // when any oval exists (widest). The restored count still lands
  // on roundTables: cleared middle cells sit in the upper-middle
  // rows, where rounds live unless the hall has almost no rounds —
  // a mixed hall with a clearing and almost no rounds is the one
  // case Reset may misplace, and it is recorded as such.
  const grid = [...rounds, ...squares, ...ovals];
  const probeKind = ovals.length > 0 ? "oval" : "round";
  // v2.12 (Wave 3, Worker C): a dance-floor centre clearing must
  // survive Reset. The stored tables carry no spec — the clearing is
  // only visible as a GAP: with the floor free (danceFloor above)
  // and a middle-column row (x 50) empty where a table WOULD have
  // covered the floor, that row was cleared, not merely absent. A
  // missing cell outside the floor band (e.g. the last row of a
  // partial grid) is not a clearing, and neither is a hall whose
  // middle column covers the floor (danceFloor false there, so this
  // block never runs). The cleared count restores the ORIGINAL round
  // count — the stored tables are already post-clearing (12 tables
  // with a clearing store 9) — and the clearing only applies to
  // 9–12 round tables (validateCustomLayout's rule), so a gap in a
  // bigger hall never invents one. Reset then re-generates the exact
  // map the host saved, floor included.
  let danceFloorClearing: boolean | undefined;
  let roundTables = rounds.length;
  // A 3-column hall is the only shape a clearing applies to — and
  // its front middle table always survives a clearing (the front row
  // never reaches the floor), so a stored map with NO table near x 50
  // is a 2-column hall, not a cleared one. Without this guard an
  // 8-table hall (x 24/76) would "gain" a clearing from its empty
  // middle.
  const hasMiddleColumn = grid.some((t) => Math.abs(t.x - 50) <= 12);
  if (danceFloor && grid.length > 0 && hasMiddleColumn) {
    const scale = grid[0]?.scale ?? 1;
    const rowYs = [...new Set(grid.map((t) => t.y))].sort((a, b) => a - b);
    let cleared = 0;
    for (let i = 0; i < rowYs.length; i++) {
      const y = rowYs[i];
      // A middle table may have been nudged a step (5%) by the
      // editor; 12% tolerance still separates it from the side
      // columns (x 20 / 80 in a 3-column hall).
      const hasMiddle = grid.some((t) => t.y === y && Math.abs(t.x - 50) <= 12);
      if (hasMiddle) continue;
      // The last row is ambiguous when it holds a single table: the
      // original grid's last row may have held one cell (no middle
      // to clear) or two (middle cleared) — both store the same map.
      // Take the minimal reading (no clearing there): Reset
      // re-generates the identical map either way, and the smaller
      // count is the spec the host most likely described.
      const isLastRow = i === rowYs.length - 1;
      const rowCount = grid.filter((t) => t.y === y).length;
      if (isLastRow && rowCount <= 1) continue;
      if (
        tableOverlapsDanceFloor({ label: "T", kind: probeKind, x: 50, y, scale })
      ) {
        cleared++;
      }
    }
    if (cleared > 0 && grid.length + cleared >= 9 && grid.length + cleared <= 12) {
      danceFloorClearing = true;
      roundTables = rounds.length + cleared;
    }
  }
  // Mixed round sizes -> tableGroups, run-length in reading order.
  // One size -> no groups; the scalar summary carries it. With a
  // clearing, the groups describe the DRAWN rounds (the cleared
  // cells' sizes were never drawn) and roundTables restores the
  // requested count — the redrawn map is identical either way.
  const groups: Array<{ count: number; seats: number }> = [];
  for (const t of rounds) {
    const last = groups[groups.length - 1];
    if (last && last.seats === t.seats) last.count++;
    else groups.push({ count: 1, seats: t.seats });
  }
  const stage = features?.find((f) => f.label === "STAGE");
  const entrance = features?.find((f) => f.label === "ENTRANCE");
  return {
    roundTables,
    seatsPerRound: rounds[0]?.seats ?? 10,
    ...(groups.length > 1 ? { tableGroups: groups } : {}),
    squareTables: squares.length,
    seatsPerSquare: squares[0]?.seats ?? 8,
    ovalTables: ovals.length,
    seatsPerOval: ovals[0]?.seats ?? 10,
    longTables: longs.length,
    seatsPerLong: longs[0]?.seats ?? 20,
    vipTables: rounds.filter((t) => t.vip).length,
    danceFloor,
    ...(danceFloorClearing ? { danceFloorClearing } : {}),
    ...(head ? { headTable: true, headTableSeats: head.seats } : {}),
    ...(features
      ? {
          ...(stage
            ? {
                stagePosition: (stage.x0 <= 5
                  ? "left"
                  : stage.x1 >= 95
                    ? "right"
                    : "front") as "left" | "right" | "front",
              }
            : {}),
          screen: features.some((f) => f.label === "SCREEN"),
          auctionArea: features.some((f) => f.label === "AUCTION"),
          ...(entrance
            ? {
                entrancePosition: (entrance.x1 <= 30
                  ? "left"
                  : entrance.x0 >= 70
                    ? "right"
                    : "centre") as "left" | "right" | "centre",
              }
            : {}),
        }
      : {}),
  };
}

/**
 * Find the next free grid slot for "Add a table" (front row first,
 * then the next row). Returns null when no slot fits — the button
 * says so instead of adding a broken table.
 */
export function nextFreeSlot(tables: TableSpec[]): { x: number; y: number } | null {
  // v2.28: the grid counts round + square + oval tables — an added
  // table takes the next grid cell whatever shape the hall already
  // holds. (The slot is always a grid cell: the editor's shape
  // picker adds round/square/oval there, and long tables through
  // their own side slots — see CustomVenueEditor.)
  const grid = tables.filter((t) => t.kind === "round" || t.kind === "square" || t.kind === "oval").length;
  const longs = tables.filter((t) => t.kind === "long");
  const next = grid + 1;
  if (next > MAX_ROUND_TABLES) return null;
  // Adding a round table beside long tables keeps the placement rule:
  // vertical long tables need the sides free (≤8 round tables); a
  // horizontal long table along the bottom allows up to 16.
  const verticalLongs = longs.filter((t) => t.orient !== "h").length;
  const horizontalLongs = longs.length - verticalLongs;
  if (verticalLongs > 0 && next > 8) return null;
  if (horizontalLongs > 0 && next > 16) return null;
  const hasOval = tables.some((t) => t.kind === "oval");
  const cols = columnsFor(next, hasOval);
  const xs = next === 1 ? [50] : COLUMN_X[cols];
  const rows = Math.ceil(next / cols);
  const scale = gridTableScale(next, hasOval);
  // S-4 (NIT-2): the generator draws grid rows on the narrow 1% pitch
  // when a horizontal long table lies along the bottom (placement ===
  // "horizontal", y 89) — the slot must use the same pitch, or it
  // lands up to 4.5% off-row (3 rows x 1.5%). A head table also
  // carries orient "h" but sits at the FRONT (y 17), and the
  // generator does NOT narrow the pitch for it — so only a horizontal
  // long in the bottom half counts. (The head table's own +15 row
  // shift is a separate pre-existing gap in nextFreeSlot, not fixed
  // here; see the S-4 report note.)
  const bottomLong = longs.some((t) => t.orient === "h" && t.y > 50);
  const ys = rowYs(rows, scale, bottomLong);
  // Rows must end clear of the entrance (y 94.5), footprint included —
  // five compact rows fit, six 0.7-scale rows fit, five full-size rows
  // do not.
  const lastY = ys[ys.length - 1];
  if (lastY + roundHalfHeightPct(scale) > 94) {
    return null;
  }
  const taken = new Set(tables.map((t) => `${t.x},${t.y}`));
  // Re-lay the whole round grid for the new count and take the slot
  // the new table would occupy — but only if the re-laid grid keeps
  // every existing table where it is. In practice the grid is stable
  // while the column count does not change; when it changes (8→9
  // tables: 2→3 columns) the existing tables move, so there is no
  // free slot to add into — return null and let the host use the
  // structured form instead.
  const prevCols = columnsFor(grid, hasOval);
  if (grid > 0 && prevCols !== cols) return null;
  const r = Math.floor((next - 1) / cols);
  const c = (next - 1) % cols;
  const slot = { x: xs[c], y: ys[r] };
  if (taken.has(`${slot.x},${slot.y}`)) return null;
  return slot;
}
