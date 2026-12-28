/** Confirmed-guest seat/meal change (verbatim from booking.ts). */
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { newId } from "@/lib/tokens";
import { getGuestById } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { isNumbersFrozen } from "@/lib/shared/numbers-deadline";
import {
  assertSeatEligible,
  bookingsHasEventId,
  eventHasNoTables,
  lockGuestRow,
} from "./booking-core";

export async function changeSeatAndMeal(
  guestId: string,
  newSeatIds: string[],
  meal: string | null,
): Promise<{ seats: { tableLabel: string; seatLabel: string }[] }> {
  const guest = await getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  if (guest.status !== "CONFIRMED" && guest.status !== "ARRIVED") {
    throw new BookingError(
      "NO_VALID_HOLD",
      "Only a confirmed guest can change their seat — confirm your invitation first",
    );
  }
  const event = await getEvent(guest.eventId);
  if (!event) throw new BookingError("EVENT_NOT_FOUND", "Event not found");
  if (isNumbersFrozen(event)) {
    throw new BookingError(
      "FROZEN",
      "Seat and meal changes closed at the venue-numbers deadline — ask the host to change them for you",
    );
  }
  if (meal !== null && !event.mealOptions.includes(meal)) {
    throw new BookingError("NOT_YOUR_SEAT", "That meal is not on this event's menu");
  }
  const db = await getDb();
  // Phase 3 (M3): a seatless event has no bookings by construction —
  // a meal-only change (no new seats) must still work there. The
  // zero-booking refusal below is a seat gate, so it is skipped for
  // a meal-only change on a seatless event only. A seat CHANGE on a
  // seatless event still refuses (there is no seat to change to).
  const seatless = await eventHasNoTables(db, guest.eventId);
  // Deduplicated up front: the zero-booking guard below needs the
  // new-seat count (a meal-only change sends none).
  const seatIds = [...new Set(newSeatIds)];
  // Tenant-scoped joins: bound on BOTH sides, so a corrupt or
  // pre-composite-FK booking on a foreign seat/table neither leaks
  // its labels nor inflates this guest's party count.
  // bookings.event_id is not named (pre-010); seats/tables
  // event_id exist since 000.
  const current = rows<{ seat_id: string; table_id: string; table_label: string; seat_label: string }>(
    await db
      .prepare(
        `SELECT b.seat_id, s.table_id, t.label AS table_label, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id AND s.event_id = ?
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE b.guest_id = ?`,
      )
      .all(guest.eventId, guestId),
  );
  if (current.length === 0) {
    // Phase 3 (M3): a meal-only change (no new seats) on a seatless
    // event is allowed — there are no bookings to change, only the
    // meal. A SEAT change on a seatless event still refuses with
    // NO_VALID_HOLD, exactly as a guest with no bookings did before.
    if (!(seatless && seatIds.length === 0)) {
      throw new BookingError("NO_VALID_HOLD", "This guest has no booked seats to change");
    }
  }
  const ownSeatIds = new Set(current.map((c) => c.seat_id));
  if (seatIds.length > 0 && seatIds.length !== current.length) {
    throw new BookingError(
      "PARTY_SHORTFALL",
      `Your booking covers ${current.length} seat(s) — pick ${current.length} seat(s), or ask the host to change your party size`,
    );
  }
  // Validate every new seat BEFORE touching the old booking: free (or
  // our own), same event, keep-apart clean, accessible hold-back clean.
  const newSeats: { seatId: string; tableId: string; tableLabel: string; seatLabel: string }[] = [];
  for (const seatId of seatIds) {
    const seat = row<Record<string, unknown>>(
      await db
        .prepare(
          // Table side bound too: an own-event seat naming a
          // foreign table is corrupt — refuse it as nonexistent
          // rather than return the foreign table's label.
          `SELECT s.*, t.label AS table_label FROM seats s JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id WHERE s.id = ? AND s.event_id = ?`,
        )
        .get(seatId, guest.eventId),
    );
    if (!seat) throw new BookingError("SEAT_UNAVAILABLE", "One of those seats does not exist");
    const isOwn = ownSeatIds.has(seatId);
    if (!isOwn && seat.status !== "FREE") {
      throw new BookingError("SEAT_UNAVAILABLE", "One of those seats was just taken — please pick another");
    }
    // ONE eligibility guard: separated hall, keep-apart and the
    // accessible hold-back — the same rules as a fresh hold. (The
    // comment above always claimed all three; only keep-apart was
    // checked, so a confirmed guest could change into the other
    // hall or an accessible seat held for a waiting guest.)
    // Re-picking their OWN seat skips the hold-back: it is already
    // theirs, exactly as re-holding an own hold is allowed.
    await assertSeatEligible(db, {
      eventId: guest.eventId, guestId,
      guestSectionId: guest.sectionId,
      guestAccessRequest: guest.accessRequest,
      tableId: seat.table_id as string,
      sectionsOn: !!event.hallSections,
      audience: "guest",
      checkAccessible: !isOwn,
    });
    newSeats.push({
      seatId,
      tableId: seat.table_id as string,
      tableLabel: seat.table_label as string,
      seatLabel: seat.label as string,
    });
  }
  const result = await withTransaction(async (tx) => {
    // S-1: lock the guest row FIRST and re-check under the lock.
    // The old code did all its guards pre-transaction, then deleted
    // the old bookings and inserted new ones unguarded: a decline
    // landing between the pre-check and the insert left a DECLINED
    // guest holding a seat + booking (audit: 20/25 rounds), and two
    // concurrent changes both deleted and re-inserted, ending
    // CONFIRMED with 2 seats but 4 booking rows (11/15 rounds).
    const locked = await lockGuestRow(tx, guestId);
    if (locked.status !== "CONFIRMED" && locked.status !== "ARRIVED") {
      throw new BookingError(
        "NO_VALID_HOLD",
        "Only a confirmed guest can change their seat — confirm your invitation first",
      );
    }
    // Re-read the guest's current bookings under the lock — the
    // pre-transaction `current` is stale the moment a concurrent
    // change or decline commits.
    const currentInTx = rows<{
      seat_id: string;
      table_id: string;
      table_label: string;
      seat_label: string;
    }>(
      await tx
        .prepare(
          `SELECT b.seat_id, s.table_id, t.label AS table_label, s.label AS seat_label
           FROM bookings b
           JOIN seats s ON s.id = b.seat_id AND s.event_id = ?
           JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
           WHERE b.guest_id = ?`,
        )
        .all(guest.eventId, guestId),
    );
    if (currentInTx.length === 0) {
      // Phase 3 (M3): same meal-only seatless allowance as the
      // pre-transaction guard — recomputed under the lock, so a
      // venue change landing between the two reads cannot smuggle
      // a seat change through.
      const seatlessInTx = await eventHasNoTables(tx, guest.eventId);
      if (!(seatlessInTx && seatIds.length === 0)) {
        throw new BookingError("NO_VALID_HOLD", "This guest has no booked seats to change");
      }
    }
    if (seatIds.length > 0 && seatIds.length !== currentInTx.length) {
      throw new BookingError(
        "PARTY_SHORTFALL",
        `Your booking covers ${currentInTx.length} seat(s) — pick ${currentInTx.length} seat(s), or ask the host to change your party size`,
      );
    }
    // Re-check eligibility under the lock: a kept-apart guest, a
    // hall move or a new access request could have landed since
    // the pre-check. Own seats skip the accessible hold-back —
    // REC-3C: "own" is read from the in-transaction bookings, not
    // the stale pre-transaction set, so a concurrent change that
    // already moved this guest onto the seat is not then refused
    // its own seat by the hold-back.
    const ownSeatIdsInTx = new Set(currentInTx.map((c) => c.seat_id));
    for (const ns of newSeats) {
      await assertSeatEligible(tx, {
        eventId: guest.eventId, guestId,
        guestSectionId: locked.sectionId,
        guestAccessRequest: locked.accessRequest,
        tableId: ns.tableId,
        sectionsOn: !!event.hallSections,
        audience: "guest",
        checkAccessible: !ownSeatIdsInTx.has(ns.seatId),
      });
    }
    // Free the old seats and delete the old bookings first, then book
    // the new ones with the same conditional UPDATE holdSeat uses —
    // a seat taken between the check and the write fails the whole
    // change, and the guest keeps their old seats.
    // Writes scoped to this event too: a corrupt booking/seat row
    // in another event is that event's row to repair, never mutated
    // by this guest's change. bookings.event_id is not named
    // (pre-010) — the seat subquery carries the scope.
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id = ?
       AND seat_id IN (SELECT id FROM seats WHERE event_id = ?)`,
    ).run(guestId, guest.eventId);
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE booked_by_guest_id = ? AND event_id = ?`,
    ).run(guestId, guest.eventId);
    // S-10: the booking carries its event_id (see confirmBooking).
    // Same 000-only tolerance: the column may not exist yet.
    const hasEventId = await bookingsHasEventId(tx);
    const insertBooking = tx.prepare(
      hasEventId
        ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`
        : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const now = nowIso();
    const seats: { tableLabel: string; seatLabel: string }[] = [];
    for (const ns of newSeats) {
      const changed = (await tx
        .prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?
           WHERE id = ? AND event_id = ? AND (status = 'FREE' OR booked_by_guest_id = ?)`,
        )
        .run(guestId, ns.seatId, guest.eventId, guestId)).changes;
      if (changed === 0) {
        throw new BookingError("SEAT_UNAVAILABLE", "One of those seats was just taken — please pick again");
      }
      await insertBooking.run(newId(), guestId, ns.seatId, meal, now, ...(hasEventId ? [guest.eventId] : []));
      seats.push({ tableLabel: ns.tableLabel, seatLabel: ns.seatLabel });
    }
    if (newSeats.length === 0) {
      // Meal-only change: re-insert the same seats with the new meal.
      for (const c of currentInTx) {
        await tx.prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ? AND event_id = ?`,
        ).run(guestId, c.seat_id, guest.eventId);
        await insertBooking.run(newId(), guestId, c.seat_id, meal, now, ...(hasEventId ? [guest.eventId] : []));
        seats.push({ tableLabel: c.table_label, seatLabel: c.seat_label });
      }
    }
    await tx.prepare(`UPDATE guests SET meal = ? WHERE id = ?`).run(meal, guestId);
    return { seats };
  });
  return result;
}
