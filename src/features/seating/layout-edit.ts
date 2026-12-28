/**
 * Locked-hall edit: preview + undo (Wave 4 Slice 1, atlas W4-03).
 *
 * previewVenueLayout plans the consequences of an edit WITHOUT
 * writing (who keeps, who is released, print/catering/door) so
 * the host approves facts, not a warning. restoreVenueLayout is
 * the undo: it re-applies the previous layout and re-books the
 * guests the edit released — verified event-scoped in the same
 * transaction, so a forged guest id from another event books
 * nothing. The event's pinned hall setup version (Wave 3) is
 * untouched by both: editing a hall never moves a booked guest
 * silently, and undoing restores the exact previous seats.
 */
import { getDb, rows, withTransaction } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { listTablesWithSeats } from "./hall-reads";
import {
  rebuildHallTables, repointBookings, snapshotBookings,
} from "./seating-engine";
import {
  planLayoutConsequences,
  type BookedSeatFact,
  type LayoutConsequences,
} from "@/lib/shared/layout-consequences";
import { validateCustomLayout } from "@/lib/shared/layout-generation";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import type { TableSpec } from "@/lib/types";

export type { BookedSeatFact, LayoutConsequences };

async function currentLayout(eventId: string): Promise<TableSpec[]> {
  const tables = await listTablesWithSeats(eventId);
  // REC-3A: rows are tables. Excluding them made the preview
  // undercount capacity (8 vs a real 48), report an identical
  // layout's rows as "added", and hand undo a layout with the
  // rows — and their booked guests — silently gone.
  // accessible/displayName ride along for the same reason: undo
  // must restore the exact previous hall, not a plainer one.
  return normalizeLayoutGeometry(tables.map((t) => ({
    label: t.label, kind: t.kind as TableSpec["kind"], x: t.x, y: t.y,
    vip: t.vip, seats: t.seats.length,
    ...(t.scale !== undefined ? { scale: t.scale } : {}),
    ...(t.hPct !== undefined ? { hPct: t.hPct } : {}),
    ...(t.orient !== undefined ? { orient: t.orient } : {}),
    ...(t.accessible ? { accessible: true } : {}),
    ...(t.displayName !== undefined ? { displayName: t.displayName } : {}),
    ...(t.straight ? { straight: true } : {}),
  })));
}

async function bookedFacts(eventId: string): Promise<BookedSeatFact[]> {
  const db = await getDb();
  // Tenant-scoped joins (seatLabels / guests precedent): bound on
  // BOTH sides, so a corrupt or pre-composite-FK booking naming a
  // foreign guest or a seat naming a foreign table never puts that
  // guest's name/meal or that table's label in this host's preview.
  // bookings.event_id is not named (absent on pre-010 schemas).
  const found = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT b.guest_id, b.meal, t.label AS table_label,
              s.label AS seat_label, g.name AS guest_name
       FROM bookings b
       JOIN seats s ON s.id = b.seat_id
       JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
       JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
       WHERE s.event_id = ? ORDER BY g.name`,
    ).all(eventId),
  );
  return found.map((r) => ({
    guestId: r.guest_id as string,
    guestName: r.guest_name as string,
    tableLabel: r.table_label as string,
    seatLabel: r.seat_label as string,
    meal: (r.meal as string | null) ?? null,
  }));
}

/** Consequences of applying `next`, planned read-only. */
export async function previewVenueLayout(
  eventId: string,
  next: TableSpec[],
): Promise<{ consequences: LayoutConsequences; currentLayout: TableSpec[] }> {
  if (!(await getEvent(eventId))) throw new Error("Event not found");
  const current = await currentLayout(eventId);
  const booked = await bookedFacts(eventId);
  // Plan against the geometry apply will store (long length
  // derived from seats), so the preview the host approves is
  // the edit that happens — a grown table previews grown.
  return {
    consequences: planLayoutConsequences(
      current, normalizeLayoutGeometry(next), booked,
    ),
    currentLayout: current,
  };
}

/**
 * Undo an applied edit: restore the previous layout and re-book
 * exactly the guests that edit released (their meal rides along).
 * Guests who already re-picked a seat keep their new seat — undo
 * never steals a seat back. Returns who was restored.
 */
export async function restoreVenueLayout(
  eventId: string,
  layout: TableSpec[],
  released: BookedSeatFact[],
): Promise<{ restored: { guestId: string; guestName: string }[] }> {
  if (!(await getEvent(eventId))) throw new Error("Event not found");
  // REC-3A: undo is a layout write like any other — it passed
  // duplicate labels, x=999 and overlapping tables straight to
  // the rebuild. Same gate as updateVenueLayout, before any row
  // changes, so a refused undo leaves the hall untouched.
  layout = normalizeLayoutGeometry(layout);
  const problems = validateCustomLayout(layout);
  if (problems.length > 0) {
    throw new Error(`This hall cannot be drawn — ${problems[0]}`);
  }
  let restored: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    const booked = await snapshotBookings(tx, eventId);
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(eventId);
    const seatIds = await rebuildHallTables(tx, eventId, layout);
    // Everyone currently booked keeps their seat where it exists…
    await repointBookings(tx, eventId, seatIds, booked);
    // …then released guests who have NOT re-picked get theirs back.
    const stillBooked = new Set(booked.map((b) => b.guest_id));
    const mine = rows<{ id: string }>(
      await tx.prepare(`SELECT id FROM guests WHERE event_id = ?`).all(eventId),
    );
    const myGuestIds = new Set(mine.map((g) => g.id));
    const occupied = new Set(
      booked
        .filter((b) => seatIds.has(`${b.table_label}:${b.seat_label}`))
        .map((b) => `${b.table_label}:${b.seat_label}`),
    );
    const toRestore = released
      .filter((b) => myGuestIds.has(b.guestId) && !stillBooked.has(b.guestId))
      .filter((b) => !occupied.has(`${b.tableLabel}:${b.seatLabel}`))
      .map((b) => ({
        guest_id: b.guestId, meal: b.meal,
        table_label: b.tableLabel, seat_label: b.seatLabel,
        guest_name: b.guestName,
      }));
    const movedAgain = await repointBookings(tx, eventId, seatIds, toRestore);
    const movedIds = new Set(movedAgain.map((m) => m.guestId));
    restored = toRestore
      .filter((b) => !movedIds.has(b.guest_id))
      .map((b) => ({ guestId: b.guest_id, guestName: b.guest_name }));
    // Restored guests are confirmed again, not left INVITED.
    for (const r of restored) {
      await tx.prepare(
        `UPDATE guests SET status = 'CONFIRMED' WHERE id = ? AND event_id = ? AND status = 'INVITED'`,
      ).run(r.guestId, eventId);
    }
  });
  return { restored };
}
