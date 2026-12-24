/**
 * Hall reads (feature boundaries row 5, slice 5D; plan E7,
 * Group D database reads) — moved from the events hub into the
 * seating feature, which owns tables/seats. The seating index
 * exports these for app routes/tests; feature and sibling callers
 * (guests invite-payload/seat-pick-requests, templates,
 * seating-rules, the seating engine) route through the existing
 * @/lib/venues shim re-export (D-5-8 — R3/R2, no new shim file).
 *
 * The pure preview builders that sat beside these reads in the
 * hub are NOT here: layoutTablesForVenue / demoLayoutTables /
 * specsToPreviewTables are client-adjacent geometry and live in
 * shared/venue-layout.ts (D-5-8). getSeat, the dead single-seat
 * read that sat between the stats and settings groups, is deleted
 * at E7, not moved (D-FB5 — zero importers, re-verified 5D).
 *
 * Bodies verbatim from the hub. Server-only: imports the
 * database — client components must never import the seating
 * index that re-exports this (1d lesson).
 */
import { getDb, rows } from "@/lib/db";
import type { HallTable, Seat, SeatView, TableWithSeats } from "@/lib/types";

export async function listTables(eventId: string): Promise<HallTable[]> {
  const db = await getDb();
  return rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM tables WHERE event_id = ? ORDER BY label`)
      .all(eventId),
  ).map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    kind: r.kind as "round" | "long" | "row" | "square" | "oval",
    x: r.x as number,
    y: r.y as number,
    vip: (r.vip as number) === 1,
    scale: (r.scale as number | null) ?? undefined,
    hPct: (r.h_pct as number | null) ?? undefined,
    orient: r.orient ? (r.orient as "v" | "h") : undefined,
    accessible: (r.accessible as number | null) === 1,
    displayName: (r.display_name as string | null) ?? undefined,
    straight: (r.straight as number | null) === 1 ? true : undefined,
    sectionId: r.section_id === "men" || r.section_id === "women" ? r.section_id : null,
  }));
}

/** Tables with their seats attached — what the twin map renders.
 * A table with no seats reads `seats: []`, never undefined. */
export async function listTablesWithSeats(eventId: string): Promise<TableWithSeats[]> {
  const tables = await listTables(eventId);
  const seats = await listSeats(eventId);
  const byTable = new Map<string, SeatView[]>();
  for (const seat of seats) {
    const list = byTable.get(seat.tableId) ?? [];
    list.push(seat);
    byTable.set(seat.tableId, list);
  }
  return tables.map((t) => ({ ...t, seats: byTable.get(t.id) ?? [] }));
}

export async function listSeats(eventId: string): Promise<SeatView[]> {
  const db = await getDb();
  // Tenant-scoped join, explicit columns: bound on BOTH sides, so
  // a corrupt or pre-composite-FK seat naming a foreign table
  // never surfaces that table's label/kind/position here. LEFT
  // JOIN, like the guests precedent (row stays, foreign data
  // blanked): the seat itself is this event's row and stays
  // visible/countable with empty table fields, so capacity and
  // release checks still see it — only the foreign table is gone.
  return rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT s.id, s.table_id, s.event_id, s.label, s.status,
                s.held_by_guest_id, s.hold_expires_at, s.booked_by_guest_id,
                t.label AS table_label, t.kind AS table_kind,
                t.vip AS table_vip, t.x AS table_x, t.y AS table_y
         FROM seats s
         LEFT JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE s.event_id = ? ORDER BY t.label, CAST(s.label AS INTEGER)`,
      )
      .all(eventId),
  ).map(mapSeatView);
}

export function mapSeatView(r: Record<string, unknown>): SeatView {
  return {
    id: r.id as string,
    tableId: r.table_id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    status: r.status as Seat["status"],
    heldByGuestId: (r.held_by_guest_id as string | null) ?? null,
    holdExpiresAt: (r.hold_expires_at as string | null) ?? null,
    bookedByGuestId: (r.booked_by_guest_id as string | null) ?? null,
    // Null only for a corrupt seat naming a foreign/missing table
    // (listSeats LEFT JOIN): blank label, neutral geometry — never
    // the foreign table's own values.
    tableLabel: (r.table_label as string | null) ?? "",
    tableKind: (r.table_kind as "round" | "long" | "row" | "square" | "oval" | null) ?? "round",
    tableVip: (r.table_vip as number | null) === 1,
    tableX: (r.table_x as number | null) ?? 0,
    tableY: (r.table_y as number | null) ?? 0,
  };
}
