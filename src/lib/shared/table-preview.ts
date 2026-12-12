/**
 * Table-only venue previews (speed S-14 / S1).
 *
 * The /events/new RSC payload used to embed every venue's full
 * layout as TableWithSeats[] — ~800 seat objects carrying id,
 * tableId, status, hold/booking fields the picker never renders —
 * 458 kB of HTML. The picker draws TABLES (SeatMap positions dots
 * from index + seat count only, and in compact mode there is no
 * onSeatClick, no mySeatIds, no selectedSeatIds — the seat ids are
 * only React keys). So the server sends a table-only preview and the
 * picker re-expands the FREE seats client-side, in exactly the shape
 * layoutTablesToPreview builds (same ids, same FREE status, same
 * nulls) — the cards render pixel-identical with no SeatMap change.
 *
 * Row 5 (5A): moved verbatim from components/new-event/tablePreview.ts
 * to shared — TemplatePickerRow (templates side) imports it, and a
 * client-safe leaf lives in shared, never behind a server barrel.
 *
 * Boundary: NewEventForm still declares its `layouts` prop as
 * Record<string, TableWithSeats[]>, and TablePreview IS one (it
 * carries `seats: []` at runtime plus the count) — so the prop
 * threading, the composer and SeatMap are all untouched. Only
 * page.tsx (builds previews) and StepShape/StepLook (expand before
 * SeatMap) know the slim shape exists.
 */
import type { SeatView, TableWithSeats } from "@/lib/types";

/** A venue layout table with its seats stripped to a count. */
export interface TablePreview extends TableWithSeats {
  /** How many FREE seats this table draws. The `seats` array itself
   *  is empty on the wire — expandTablePreviews rebuilds it. */
  seatCount: number;
}

/** Strip the seat objects off a full preview layout (server side). */
export function toTablePreviews(tables: TableWithSeats[]): TablePreview[] {
  return tables.map((table) => ({
    ...table,
    seats: [],
    seatCount: table.seats.length,
  }));
}

/**
 * Rebuild the FREE seats for picker rendering (client side).
 * A table that already carries its seats (a full layout, e.g. the
 * custom-venue preview) passes through untouched. The result is
 * cached per input array (WeakMap) so SeatMap's memo is not broken
 * by a fresh array on every render.
 */
const expandedCache = new WeakMap<TableWithSeats[], TableWithSeats[]>();

export function expandTablePreviews(
  tables: TableWithSeats[],
): TableWithSeats[] {
  const cached = expandedCache.get(tables);
  if (cached) return cached;
  // Nothing to expand (a full layout, e.g. the custom-venue preview)
  // — return the input itself so SeatMap's memo keeps working.
  const needsExpansion = tables.some(
    (t) => t.seats.length === 0 && (t as TablePreview).seatCount !== undefined && (t as TablePreview).seatCount > 0,
  );
  if (!needsExpansion) {
    expandedCache.set(tables, tables);
    return tables;
  }
  const expanded = tables.map((table) => {
    const seatCount = (table as TablePreview).seatCount;
    // Full layout, or a table with genuinely no seats to draw.
    if (table.seats.length > 0 || seatCount === undefined || seatCount === 0) {
      return table;
    }
    // Drop the wire-only seatCount: the expanded table is the full
    // preview table again, seat for seat.
    const { seatCount: _dropped, ...rest } = table as TablePreview;
    const seats: SeatView[] = Array.from({ length: seatCount }, (_, i) => ({
      id: `${table.id}-${i + 1}`,
      tableId: table.id,
      eventId: table.eventId,
      label: String(i + 1),
      status: "FREE",
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: table.label,
      tableKind: table.kind,
      tableVip: table.vip,
      tableX: table.x,
      tableY: table.y,
    }));
    return { ...rest, seats };
  });
  expandedCache.set(tables, expanded);
  return expanded;
}
