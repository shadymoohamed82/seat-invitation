/** Host seating path: assign / unassign / swap (verbatim from booking.ts). */
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { newId } from "@/lib/tokens";
import { getGuestById } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { getTableColumns } from "@/lib/migrations";
import {
  assertGuestCanBook,
  assertSeatEligible,
  bookingsHasEventId,
  lockGuestRow,
} from "./booking-core";

export async function assignSeatToGuest(
  eventId: string,
  guestId: string,
  seatId: string,
  opts?: { vip?: boolean; overridePartySize?: boolean; overrideReason?: string },
): Promise<void> {
  const guest = await getGuestById(guestId);
  if (!guest || guest.eventId !== eventId) {
    throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  }
  // The host's own assign respects the rules the host set —
  // keep-apart (v2.6 P1-3) AND the separated hall (E11), the same
  // guard guest self-pick uses. (Before: keep-apart only, so the
  // host could seat a women's-hall guest in the men's hall while
  // her own tap on that seat was refused.)
  const event = await getEvent(eventId);
  const sectionsOn = !!event?.hallSections;
  // Tenant scope (Inventory33): scoped to this event like the
  // conditional seat UPDATE below — unscoped, assigning another
  // event's seat id answered WRONG_HALL from that event's table
  // instead of the SEAT_UNAVAILABLE a nonexistent seat gets.
  // The table side is bound too: an own-event seat naming a
  // foreign table is corrupt, and the eligibility guard would
  // read that table as absent and wave the assign through
  // unchecked (keep-apart / separated hall bypassed). Refuse it
  // with the same SEAT_UNAVAILABLE a missing seat gets.
  const seatRow = row<{ table_id: string; valid_table_id: string | null }>(
    await (await getDb())
      .prepare(
        `SELECT s.table_id, t.id AS valid_table_id
         FROM seats s LEFT JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         WHERE s.id = ? AND s.event_id = ?`,
      )
      .get(seatId, eventId),
  );
  if (seatRow && !seatRow.valid_table_id) {
    throw new BookingError("SEAT_UNAVAILABLE", "That seat is not free");
  }
  if (seatRow) {
    await assertSeatEligible(await getDb(), {
      eventId, guestId, guestSectionId: guest.sectionId,
      tableId: seatRow.table_id, sectionsOn, audience: "host",
    });
  }
  await withTransaction(async (tx) => {
    // S-1: lock the guest row FIRST and re-check under the lock.
    // Without this, a decline that committed after the pre-check
    // above left the guest DECLINED and the assign then resurrected
    // them to INVITED with a booking (audit: 18/20 rounds).
    const locked = await lockGuestRow(tx, guestId);
    if (locked.eventId !== eventId) {
      throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
    }
    // S-2: a decline is final unless the host re-invites — the
    // assign refuses with a host-facing reason instead of silently
    // resurrecting the guest. (The generic assertGuestCanBook
    // message is guest-facing; the host doing the assigning needs
    // to be told what to do instead.)
    if (locked.status === "DECLINED") {
      throw new BookingError(
        "GUEST_DECLINED",
        "This guest declined the invitation — re-invite them before assigning a seat",
      );
    }
    assertGuestCanBook(locked);
    // Re-check eligibility under the guest lock: the guest's hall
    // or the table's hall may have moved since the pre-check.
    if (seatRow) {
      await assertSeatEligible(tx, {
        eventId, guestId, guestSectionId: locked.sectionId,
        tableId: seatRow.table_id, sectionsOn, audience: "host",
      });
    }
    // S-2: party size, counted under the lock (booked + live held
    // seats) — unless the host explicitly overrides WITH a reason.
    // A bare override flag, or a blank reason, does not count: the
    // reason is the record of why this party went over size.
    const held = row<{ n: number }>(
      await tx
        .prepare(
          `SELECT COUNT(*) AS n FROM seats
           WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?)
             AND (status = 'BOOKED' OR (status = 'HELD' AND hold_expires_at > ?))`,
        )
        .get(locked.eventId, guestId, guestId, nowIso()),
    );
    const hasOverride = opts?.overridePartySize === true && (opts.overrideReason?.trim() ?? "") !== "";
    if ((held?.n ?? 0) >= locked.partySize && !hasOverride) {
      throw new BookingError(
        "PARTY_LIMIT",
        `This invitation covers ${locked.partySize} seat(s) — assign an extra seat only with an override reason`,
      );
    }
    const changed = (await tx
      .prepare(
        `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?, held_by_guest_id = NULL, hold_expires_at = NULL
         WHERE id = ? AND event_id = ? AND status = 'FREE'`,
      )
      .run(guestId, seatId, eventId)).changes;
    if (changed === 0) {
      throw new BookingError("SEAT_UNAVAILABLE", "That seat is not free");
    }
    // S-10: the booking carries its event_id (see confirmBooking).
    // Same 000-only tolerance: the column may not exist yet.
    const hasEventId = await bookingsHasEventId(tx);
    await tx.prepare(
      hasEventId
        ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, NULL, ?, ?)`
        : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, NULL, ?)`,
    ).run(newId(), guestId, seatId, nowIso(), ...(hasEventId ? [eventId] : []));
    // S-2: never regress CONFIRMED / ARRIVED → INVITED. Assigning
    // an extra seat to a guest who already confirmed keeps them
    // confirmed (their meal and note stay attached to a confirmed
    // guest); anyone else becomes INVITED with an assigned seat.
    // Same 000-only tolerance as the booking above: guests.is_vip
    // arrives with migration 007 and waitlist_at with 032, so on an
    // older database those columns are not written at all.
    // REC-3C: a plain (bulk/suggestion) assign must never DEMOTE a
    // VIP — opts.vip only ever sets the flag; clearing VIP is not
    // a side effect of seating someone. And an assigned seat is a
    // waitlist promotion: waitlist_at clears in the same write, so
    // host counts never keep a seated guest "still waiting".
    const guestColumns = await getTableColumns(tx, "guests");
    const sets = ["mode = 'assigned'"];
    const params: unknown[] = [];
    if (guestColumns.includes("is_vip")) {
      sets.push("is_vip = CASE WHEN ? = 1 THEN 1 ELSE is_vip END");
      params.push(opts?.vip ? 1 : 0);
    }
    if (guestColumns.includes("waitlist_at")) sets.push("waitlist_at = NULL");
    sets.push(
      "status = CASE WHEN status IN ('CONFIRMED', 'ARRIVED') THEN status ELSE 'INVITED' END",
    );
    await tx
      .prepare(`UPDATE guests SET ${sets.join(", ")} WHERE id = ?`)
      .run(...params, guestId);
  });
}

/** Free a booked/reserved seat back to the hall (host action). */
export async function unassignSeat(eventId: string, seatId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const seat = row<{ booked_by_guest_id: string | null; status: string }>(
      await tx
        .prepare(`SELECT booked_by_guest_id, status FROM seats WHERE id = ? AND event_id = ?`)
        .get(seatId, eventId),
    );
    if (!seat) return;
    const ownerId = seat.booked_by_guest_id;
    if (!ownerId) {
      // No booked owner (FREE, or a HELD seat): free it only while
      // it still has no booked owner, so a concurrent assign that
      // just booked it is never silently undone.
      await tx.prepare(
        `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
         WHERE id = ? AND event_id = ? AND booked_by_guest_id IS NULL`,
      ).run(seatId, eventId);
      return;
    }
    // S-1: lock the owner's row FIRST, then re-read the seat under
    // the lock. Without the lock, a concurrent change/decline for
    // the owner could move or release the seat between the read and
    // the free, and the guest was left CONFIRMED with no seats (or
    // a seat was freed out from under a guest who had just moved).
    const lockedOwner = await lockGuestRow(tx, ownerId);
    const current = row<{ booked_by_guest_id: string | null }>(
      await tx
        .prepare(`SELECT booked_by_guest_id FROM seats WHERE id = ? AND event_id = ?`)
        .get(seatId, eventId),
    );
    if (current?.booked_by_guest_id !== ownerId) {
      // The seat changed hands while we waited for the lock — the
      // host retries against the new state instead of freeing a seat
      // that is no longer this guest's.
      throw new BookingError(
        "SEAT_UNAVAILABLE",
        "That seat changed just now — try again",
      );
    }
    const changed = (await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE id = ? AND event_id = ? AND booked_by_guest_id = ?`,
    ).run(seatId, eventId, ownerId)).changes;
    if (changed === 0) {
      throw new BookingError(
        "SEAT_UNAVAILABLE",
        "That seat changed just now — try again",
      );
    }
    await tx.prepare(`DELETE FROM bookings WHERE seat_id = ?`).run(seatId);
    // A confirmed guest whose LAST seat was just freed goes back to
    // INVITED instead of silently staying CONFIRMED with no seats
    // (an ARRIVED guest keeps ARRIVED — they are already in the
    // building, and un-seating them must not un-arrive them).
    // Tenant scope: only THIS event's guest is ever status-flipped
    // — a seat corruptly booked by a foreign guest is freed above
    // (it is this hall's seat), but that guest's status is their
    // own event's state. The remaining count is event-scoped too:
    // a corrupt foreign seat booked by this guest must not keep
    // them CONFIRMED with no seat in this event.
    if (lockedOwner.eventId === eventId && lockedOwner.status === "CONFIRMED") {
      const remaining = row<{ n: number }>(
        await tx
          .prepare(
            `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND booked_by_guest_id = ? AND status = 'BOOKED'`,
          )
          .get(eventId, ownerId),
      );
      if ((remaining?.n ?? 0) === 0) {
        await tx.prepare(
          `UPDATE guests SET status = 'INVITED' WHERE id = ? AND status = 'CONFIRMED'`,
        ).run(ownerId);
      }
    }
  });
}

/** Swap two guests' booked seats (both must hold the same seat count). */
export async function swapGuestSeats(
  eventId: string,
  guestAId: string,
  guestBId: string,
): Promise<void> {
  if (guestAId === guestBId) return;
  await withTransaction(async (tx) => {
    // S-1: lock BOTH guest rows FIRST, in a FIXED order (sorted
    // guest id). The old code locked seats first and never locked
    // guest rows at all, so a decline racing the swap deadlocked
    // against it (decline locks guest-row-first, swap locks
    // seats-first) and the loser aborted as a raw 500 — and when
    // the swap won, the declined guest kept the other's seat. A
    // fixed lock order kills the deadlock: every operation that
    // needs two guest rows takes them in the same order.
    const [firstId, secondId] = [guestAId, guestBId].sort();
    const first = await lockGuestRow(tx, firstId);
    const second = await lockGuestRow(tx, secondId);
    const lockedA = firstId === guestAId ? first : second;
    const lockedB = firstId === guestBId ? first : second;
    if (lockedA.eventId !== eventId || lockedB.eventId !== eventId) {
      throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
    }
    if (lockedA.status === "DECLINED" || lockedB.status === "DECLINED") {
      throw new BookingError(
        "GUEST_DECLINED",
        "One of those guests declined the invitation — re-invite them before swapping seats",
      );
    }
    // Re-read both guests' seats AFTER locking both rows — the
    // pre-transaction state is stale the moment a concurrent change
    // or decline commits. The table side is bound too: an own seat
    // naming a foreign table is corrupt — the eligibility guard
    // would read that table as absent and wave the swap through
    // unchecked — so it does not count as a swappable seat and the
    // count check below refuses, moving nothing.
    // REC-3C: the booking meal travels WITH THE GUEST, not the
    // seat — read each side's meals here so the writes below can
    // keep them attached to their owner (before, swapping seats
    // also swapped meals while guests.meal stayed put, so the
    // kitchen count and the guest's card disagreed).
    const readSeats = async (guestId: string) =>
      rows<{ id: string; table_id: string; meal: string | null }>(
        await tx
          .prepare(
            `SELECT s.id, s.table_id, b.meal FROM seats s
             JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
             LEFT JOIN bookings b ON b.seat_id = s.id AND b.guest_id = ?
             WHERE s.event_id = ? AND s.booked_by_guest_id = ? AND s.status = 'BOOKED'`,
          )
          .all(guestId, eventId, guestId),
      );
    const seatsA = await readSeats(guestAId);
    const seatsB = await readSeats(guestBId);
    if (seatsA.length === 0 || seatsA.length !== seatsB.length) {
      throw new BookingError(
        "NOT_YOUR_SEAT",
        "Both guests must hold the same number of booked seats to swap",
      );
    }
    // A swap is a seating path like any other: neither guest may
    // land in the other separated hall or at a table holding
    // someone they must not sit with. The partner leaving that
    // table in the same swap does not count against keep-apart.
    // (Before: swap checked neither — it bypassed both rules.)
    const sectionsOn = !!(await getEvent(eventId))?.hallSections;
    const tablesA = new Set(seatsA.map((s) => s.table_id));
    const tablesB = new Set(seatsB.map((s) => s.table_id));
    for (const tableId of tablesB) {
      if (tablesA.has(tableId)) continue; // already at that table
      await assertSeatEligible(tx, {
        eventId, guestId: guestAId, guestSectionId: lockedA.sectionId,
        tableId, sectionsOn, audience: "host", excludeGuestIds: [guestBId],
      });
    }
    for (const tableId of tablesA) {
      if (tablesB.has(tableId)) continue; // already at that table
      await assertSeatEligible(tx, {
        eventId, guestId: guestBId, guestSectionId: lockedB.sectionId,
        tableId, sectionsOn, audience: "host", excludeGuestIds: [guestAId],
      });
    }
    // Every seat write is conditional on the ownership read under
    // the lock: a seat that changed hands anyway fails the whole
    // swap instead of writing a booking for the wrong guest.
    const updateSeat = tx.prepare(
      `UPDATE seats SET booked_by_guest_id = ? WHERE id = ? AND event_id = ? AND status = 'BOOKED' AND booked_by_guest_id = ?`,
    );
    const updateBooking = tx.prepare(
      `UPDATE bookings SET guest_id = ?, meal = ? WHERE seat_id = ? AND guest_id = ?`,
    );
    for (let i = 0; i < seatsA.length; i++) {
      const c1 = (await updateSeat.run(guestBId, seatsA[i].id, eventId, guestAId)).changes;
      const c2 = (await updateBooking.run(guestBId, seatsB[i].meal, seatsA[i].id, guestAId)).changes;
      const c3 = (await updateSeat.run(guestAId, seatsB[i].id, eventId, guestBId)).changes;
      const c4 = (await updateBooking.run(guestAId, seatsA[i].meal, seatsB[i].id, guestBId)).changes;
      if (c1 === 0 || c2 === 0 || c3 === 0 || c4 === 0) {
        throw new BookingError(
          "NOT_YOUR_SEAT",
          "One of those seats changed just now — try the swap again",
        );
      }
    }
  });
}
