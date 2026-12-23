/**
 * E11 — assigning guests and tables to a separated hall.
 *
 * The host places each guest and each table in exactly one hall
 * (men / women); unassigned is a real, named state (the guest sees
 * neither hall, the table is hidden from guests) — never a guess.
 * Assignment requires the event to have separated halls on, and a
 * guest/table from another event answers "not found" (no leak).
 * Moving a guest who already holds/books a seat in the other hall
 * releases those seats in the same transaction: a booking must
 * never strand a guest in a hall they no longer belong to.
 * Server-only: imports the database.
 */
import { row, withTransaction } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { isHallSectionId, type HallSectionId } from "@/lib/shared/hall-sections";
import { getEvent } from "./event-read";

async function requireSections(eventId: string) {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  if (!event.hallSections) {
    throw new Error("This event has no separated halls — turn them on in Settings first.");
  }
  return event;
}

type Tx = Parameters<Parameters<typeof withTransaction>[0]>[0];

/** Release one guest's holds/bookings outside their new hall. */
async function releaseStraySeats(tx: Tx, eventId: string, guestId: string, sectionId: HallSectionId | null) {
  // Tenant scope: the table join is bound to the seat's event and
  // LEFT, so a corrupt seat pointing at another event's table
  // reads as an unassigned table (released) — the foreign table's
  // hall must never decide whether this guest keeps their seat.
  const hall = sectionId === null ? "" : "AND (t.section_id IS NULL OR t.section_id != ?)";
  const stray = `SELECT s.id FROM seats s
       LEFT JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
       WHERE s.event_id = ? AND (s.held_by_guest_id = ? OR s.booked_by_guest_id = ?)
         ${hall}`;
  const params = sectionId === null ? [eventId, guestId, guestId] : [eventId, guestId, guestId, sectionId];
  const seats = (await tx.prepare(stray).all(...params)) as { id: string }[];
  for (const seat of seats) {
    await tx.prepare(`DELETE FROM bookings WHERE seat_id = ? AND guest_id = ?`).run(seat.id, guestId);
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL,
         hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE id = ? AND event_id = ?`,
    ).run(seat.id, eventId);
  }
}

export async function assignGuestSection(
  eventId: string,
  guestId: string,
  sectionId: HallSectionId | null,
): Promise<void> {
  await requireSections(eventId);
  if (sectionId !== null && !isHallSectionId(sectionId)) {
    throw new Error("A guest's hall must be men or women.");
  }
  await withTransaction(async (tx) => {
    const guest = row<{ id: string }>(
      await tx.prepare(`SELECT id FROM guests WHERE id = ? AND event_id = ?`).get(guestId, eventId),
    );
    if (!guest) throw new Error("Guest not found");
    await tx.prepare(`UPDATE guests SET section_id = ? WHERE id = ? AND event_id = ?`).run(sectionId, guestId, eventId);
    await releaseStraySeats(tx, eventId, guestId, sectionId);
  });
  await recordAudit(eventId, "settings_changed", "host", `Guest hall: ${sectionId ?? "unassigned"}`);
}

/**
 * Bulk-assign guests to one hall (or unassign): the host places a
 * whole family/list at once instead of one select per guest.
 * All-or-nothing: every id must belong to THIS event (a foreign or
 * stale id refuses the whole batch, nothing half-moved, no leak
 * about which id failed); duplicates collapse; each moved guest's
 * seats outside the new hall release in the same transaction.
 */
export async function assignGuestsSection(
  eventId: string,
  guestIds: string[],
  sectionId: HallSectionId | null,
): Promise<{ assigned: number }> {
  await requireSections(eventId);
  if (sectionId !== null && !isHallSectionId(sectionId)) {
    throw new Error("A guest's hall must be men or women.");
  }
  const ids = [...new Set(guestIds)];
  if (ids.length === 0) throw new Error("Choose at least one guest.");
  if (ids.length > 600) throw new Error("Too many guests in one assignment.");
  await withTransaction(async (tx) => {
    const marks = ids.map(() => "?").join(", ");
    const found = (await tx.prepare(
      `SELECT id FROM guests WHERE event_id = ? AND id IN (${marks})`,
    ).all(eventId, ...ids)) as { id: string }[];
    if (found.length !== ids.length) throw new Error("Guest not found");
    for (const id of ids) {
      await tx.prepare(`UPDATE guests SET section_id = ? WHERE id = ? AND event_id = ?`).run(sectionId, id, eventId);
      await releaseStraySeats(tx, eventId, id, sectionId);
    }
  });
  await recordAudit(eventId, "settings_changed", "host", `Guest halls bulk: ${ids.length} -> ${sectionId ?? "unassigned"}`);
  return { assigned: ids.length };
}

export async function assignTableSection(
  eventId: string,
  tableId: string,
  sectionId: HallSectionId | null,
): Promise<void> {
  await requireSections(eventId);
  if (sectionId !== null && !isHallSectionId(sectionId)) {
    throw new Error("A table's hall must be men or women.");
  }
  await withTransaction(async (tx) => {
    const table = row<{ id: string }>(
      await tx.prepare(`SELECT id FROM tables WHERE id = ? AND event_id = ?`).get(tableId, eventId),
    );
    if (!table) throw new Error("Table not found");
    await tx.prepare(`UPDATE tables SET section_id = ? WHERE id = ? AND event_id = ?`).run(sectionId, tableId, eventId);
    // Mirror the guest-side move (releaseStraySeats): a guest booked
    // or holding at this table who belongs to the OTHER hall (or no
    // hall) is released in the same transaction — moving the table
    // must never strand them seated in a hall that is not theirs.
    // (Before: the table moved and its booked guests stayed booked
    // in the other hall, invisible to themselves.)
    // Tenant scope: the guest join is bound to the seat's event,
    // so a corrupt seat booked to another event's guest reads as
    // unassigned (released, exactly like a missing guest) — the
    // foreign guest's hall must never keep them seated here.
    const stray = (await tx.prepare(
      `SELECT s.id, s.held_by_guest_id, s.booked_by_guest_id
       FROM seats s LEFT JOIN guests g
         ON g.id = COALESCE(s.booked_by_guest_id, s.held_by_guest_id)
         AND g.event_id = s.event_id
       WHERE s.table_id = ? AND s.event_id = ?
         AND (s.booked_by_guest_id IS NOT NULL OR s.held_by_guest_id IS NOT NULL)
         AND (? IS NULL OR g.section_id IS NULL OR g.section_id != ?)`,
    ).all(tableId, eventId, sectionId, sectionId)) as {
      id: string; held_by_guest_id: string | null; booked_by_guest_id: string | null;
    }[];
    for (const seat of stray) {
      const owner = seat.booked_by_guest_id ?? seat.held_by_guest_id;
      if (owner) {
        await tx.prepare(`DELETE FROM bookings WHERE seat_id = ? AND guest_id = ?`).run(seat.id, owner);
      }
      await tx.prepare(
        `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL,
           hold_expires_at = NULL, booked_by_guest_id = NULL
         WHERE id = ? AND event_id = ?`,
      ).run(seat.id, eventId);
    }
  });
  await recordAudit(eventId, "settings_changed", "host", `Table hall: ${sectionId ?? "unassigned"}`);
}
