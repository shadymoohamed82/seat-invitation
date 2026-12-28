/** Guest confirm/decline path (verbatim from booking.ts). */
import { rows, withTransaction, nowIso } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { newId } from "@/lib/tokens";
import { getGuestById } from "@/lib/guests";
import {
  emitGuestRsvpConfirmed, emitGuestRsvpDeclined,
} from "@/lib/automation/agent-events-domain";
import {
  assertGuestCanBook,
  bookingsHasEventId,
  eventHasNoTables,
  lockGuestRow,
} from "./booking-core";

export async function confirmBooking(
  guestId: string,
  meal: string | null,
  note: string | null,
  opts?: {
    answers?: Record<string, string>;
    /** Fewer people are coming than the invitation covers. */
    partyComing?: number;
    /** v2.6 (P0-4): "entrance" or "step-free" — a structured request. */
    accessRequest?: "entrance" | "step-free";
  },
): Promise<{ seats: { tableLabel: string; seatLabel: string }[] }> {
  const guest = await getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  if (guest.status === "DECLINED") {
    throw new BookingError("GUEST_DECLINED", "This guest declined the invitation");
  }
  // Same approval gate as holdSeat: confirming without a hold is
  // impossible, but never let an unapproved general guest confirm even
  // if a hold somehow exists (defense in depth).
  if (guest.source === "general" && !guest.approved) {
    throw new BookingError(
      "NOT_APPROVED",
      "The host hasn't approved this invitation yet",
    );
  }
  const result = await withTransaction(async (tx) => {
    // P0-3: lock the guest row FIRST and re-check under the lock —
    // the pre-transaction DECLINED check above is stale the moment a
    // decline commits. Without the lock, a decline landing between
    // the assigned-seat read below and the CONFIRMED write left the
    // guest CONFIRMED with no seats and no bookings (the assigned
    // path has no conditional UPDATE to save it).
    const locked = await lockGuestRow(tx, guestId);
    assertGuestCanBook(locked);
    // REC-3B: expiry is judged when the transaction actually runs,
    // after any wait for the guest-row lock / writer queue — never
    // at request-arrival time. A hold that expired while this
    // confirm waited is expired, however fresh it was on arrival.
    const now = nowIso();
    // Tenant-scoped joins, bound on BOTH sides (seat and table to
    // the locked guest's event): a corrupt or pre-composite-FK row
    // — a foreign seat held/booked by this guest, or an own seat
    // naming a foreign table — neither leaks its labels, counts
    // toward the party, nor is booked/meal-written below. It reads
    // as no hold at all, exactly like an expired one.
    // bookings.event_id is not named (nullable legacy, pre-010);
    // seats/tables event_id exist since 000.
    const held = rows<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT s.*, t.label AS table_label
           FROM seats s JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
           WHERE s.event_id = ? AND s.held_by_guest_id = ? AND s.status = 'HELD' AND s.hold_expires_at > ?`,
        )
        .all(locked.eventId, guestId, now),
    );
    // VIP/assigned: seats the host already booked for this guest.
    const assigned = rows<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT s.*, t.label AS table_label
           FROM seats s JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
           WHERE s.event_id = ? AND s.booked_by_guest_id = ? AND s.status = 'BOOKED'`,
        )
        .all(locked.eventId, guestId),
    );
    // Phase 3 (M3): a seatless event has no seats to hold — the
    // NO_VALID_HOLD and PARTY_SHORTFALL gates below are SEAT gates,
    // so they are skipped when the event has no tables. The branch
    // is conditioned on the EVENT (its table count, read under the
    // lock), never on the guest or the request — a seated event
    // keeps both gates exactly as before (R3).
    const seatless = await eventHasNoTables(tx, locked.eventId);
    if (held.length === 0 && assigned.length === 0 && !seatless) {
      throw new BookingError(
        "NO_VALID_HOLD",
        "Your hold expired — please pick a seat again",
      );
    }
    // v2.5 (A2): the shortfall is explicit or it is refused.
    const heldCount = held.length + assigned.length;
    const partyComing = opts?.partyComing;
    if (heldCount < locked.partySize && !seatless) {
      if (
        partyComing === undefined ||
        partyComing !== heldCount ||
        partyComing >= locked.partySize
      ) {
        throw new BookingError(
          "PARTY_SHORTFALL",
          `Your invitation covers ${locked.partySize} seats but only ${heldCount} are held — pick ${locked.partySize - heldCount} more, or say fewer of you are coming`,
        );
      }
    }
    // S-10: the booking carries its event_id, so 010's composite
    // FKs check it instead of skipping the row as NULL (MATCH
    // SIMPLE). The event is the locked guest's event — read under
    // the lock, never from a stale pre-transaction read. On a
    // 000-only database (migration-upgrade fixtures) the column
    // does not exist yet and the booking is written the old way —
    // 010 backfills it.
    const hasEventId = await bookingsHasEventId(tx);
    const insertBooking = tx.prepare(
      hasEventId
        ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`
        : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const seats: { tableLabel: string; seatLabel: string }[] = [];
    for (const seat of held) {
      // Conditional update again: re-verify the hold is still ours and
      // unexpired, in the same statement that books it. Booking
      // CLEARS the hold columns: a BOOKED seat that still carries
      // held_by_guest_id is freed by the NEXT decline/remove of the
      // holder (declineInvitation / removeGuest match on held_by OR
      // booked_by), so after a swap that stale hold would free the
      // OTHER guest's seat while their booking row survived — the
      // swap-decline race (S-1) cannot pass without this line.
      const changed = (await tx
        .prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?, held_by_guest_id = NULL, hold_expires_at = NULL
           WHERE id = ? AND event_id = ? AND status = 'HELD' AND held_by_guest_id = ? AND hold_expires_at > ?`,
        )
        .run(guestId, seat.id as string, locked.eventId, guestId, now)).changes;
      if (changed === 0) {
        throw new BookingError(
          "SEAT_UNAVAILABLE",
          "One of your seats was just taken — please pick again",
        );
      }
      await insertBooking.run(newId(), guestId, seat.id as string, meal, now, ...(hasEventId ? [locked.eventId] : []));
      seats.push({
        tableLabel: seat.table_label as string,
        seatLabel: seat.label as string,
      });
    }
    for (const seat of assigned) {
      await tx.prepare(`UPDATE bookings SET meal = ? WHERE seat_id = ? AND guest_id = ?`).run(
        meal,
        seat.id as string,
        guestId,
      );
      seats.push({
        tableLabel: seat.table_label as string,
        seatLabel: seat.label as string,
      });
    }
    // A declared shortfall shrinks the party (A2): the dashboard then
    // counts the smaller party, and the missing seats were never
    // promised to anyone. REC-3B: the shrink applies ONLY when the
    // declaration matches the seats actually being booked (seated
    // event), or is a sane smaller party (seatless event, where
    // there are no seats to match). A declaration below the held
    // count used to book every held seat while recording the
    // smaller party — booked seats and party_size disagreed, and a
    // re-confirm could shrink the party under already-booked seats.
    const declaredShrink =
      partyComing !== undefined &&
      partyComing >= 1 &&
      partyComing < locked.partySize &&
      (seatless || partyComing === heldCount)
        ? partyComing
        : undefined;
    if (declaredShrink !== undefined) {
      await tx.prepare(`UPDATE guests SET party_size = ? WHERE id = ?`).run(
        declaredShrink,
        guestId,
      );
    }
    // Never regress ARRIVED → CONFIRMED (hardening slice B, the
    // assignSeatToGuest precedent): a guest already through the
    // door who re-confirms (assigned seats / meal change) keeps
    // ARRIVED — checked_in_at is set, and door/stats read status.
    await tx.prepare(
      `UPDATE guests SET status = CASE WHEN status = 'ARRIVED' THEN 'ARRIVED' ELSE 'CONFIRMED' END,
         meal = ?, note = ? WHERE id = ?`,
    ).run(meal, note, guestId);
    // v2.6 (P0-4): a structured access request rides in the same
    // transaction as the booking — never half-saved. It is a flag the
    // dashboard shows, not a note the host has to notice.
    if (opts?.accessRequest) {
      await tx.prepare(`UPDATE guests SET access_request = ? WHERE id = ?`).run(
        opts.accessRequest,
        guestId,
      );
    }
    // The guest's answers to the host's custom questions (A4) ride
    // in the same transaction as the booking — never half-saved.
    if (opts?.answers && Object.keys(opts.answers).length > 0) {
      await tx.prepare(`UPDATE guests SET answers = ? WHERE id = ?`).run(
        JSON.stringify(opts.answers),
        guestId,
      );
    }
    // Automation emit (off by default): transition into
    // CONFIRMED only — a re-confirm (already CONFIRMED/ARRIVED)
    // emits nothing, so counts in the payload stay stable.
    if (locked.status !== "CONFIRMED" && locked.status !== "ARRIVED") {
      await emitGuestRsvpConfirmed(
        locked.eventId, guestId,
        declaredShrink ?? locked.partySize,
      );
    }
    return { seats };
  });
  return result;
}

/** "Can't make it" — releases holds and bookings, marks the guest declined. */
export async function declineInvitation(guestId: string): Promise<void> {
  const guest = await getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  await withTransaction(async (tx) => {
    // P0-3: lock the guest row FIRST. A hold/confirm racing this
    // decline either locks first (then this decline waits and releases
    // what it booked — final state DECLINED, nothing held) or waits
    // behind this lock (then it re-reads DECLINED under the lock and
    // is rejected with GUEST_DECLINED). Either way the decline wins
    // and no seat stays held or booked.
    const locked = await lockGuestRow(tx, guestId);
    // Hardening slice B: an ARRIVED guest cannot decline — they
    // are already in the building (the declineWalkIn precedent).
    // Flipping them to DECLINED freed their seat while
    // checked_in_at + checkin_events still said they entered, so
    // counts and the night record disagreed. No-op success, like
    // declining twice.
    if (locked.status === "ARRIVED") return;
    const wasDeclined = locked.status === "DECLINED";
    // Writes scoped to the locked guest's event: a corrupt foreign
    // seat held/booked by this guest, and the corrupt booking on
    // it, are that event's rows to repair — this guest's decline
    // never frees or deletes another event's state.
    // bookings.event_id is not named (nullable legacy, pre-010);
    // the seat subquery carries the scope.
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?)`,
    ).run(locked.eventId, guestId, guestId);
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id = ?
       AND seat_id IN (SELECT id FROM seats WHERE event_id = ?)`,
    ).run(guestId, locked.eventId);
    await tx.prepare(`UPDATE guests SET status = 'DECLINED' WHERE id = ?`).run(guestId);
    // Automation emit (off by default): first decline only.
    if (!wasDeclined) await emitGuestRsvpDeclined(locked.eventId, guestId);
  });
}

/**
 * VIP assign — the host books a seat FOR a VIP guest in advance.
 * The seat is locked: the guest's link shows the reserved seat and they
 * only confirm + choose a meal (their mode becomes 'assigned').
 *
 * v2.12 (Wave 3, Worker C): this one function also serves bulk
 * seating and suggestions, so `opts.vip` is the ONLY path that sets
 * the guest's VIP flag (migration 007). The dashboard's two-tap VIP
 * assign passes { vip: true }; bulk seating and suggestions pass
 * nothing — an assigned seat is not a VIP seat, and assigning never
 * clears a VIP flag the guest already holds (REC-3C).
 * The flag is set in the same transaction as the booking, so a seat
 * can never be booked without its VIP state, or vice versa.
 *
 * S-2 gates (all checked under the guest-row lock, so a decline
 * landing a millisecond earlier is seen): a DECLINED guest is
 * refused with GUEST_DECLINED and a host-facing reason (the host
 * must re-invite first — an assign never resurrects a decline);
 * the party size is enforced unless the host explicitly overrides
 * WITH a reason (`overridePartySize` + non-blank
 * `overrideReason`); and assigning an extra seat to a CONFIRMED or
 * ARRIVED guest keeps their status (their confirmation, meal and
 * note are never undone by a host tap). No route passes an override
 * today, so the dashboard always enforces party size; the override
 * exists for a future host-override flow.
 */
