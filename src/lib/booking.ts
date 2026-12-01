/**
 * The booking engine — the heart of the product.
 *
 * Every state change here follows the researched best practice for
 * high-concurrency booking (see README.md "Why a seat can never be
 * double-booked"):
 *
 *  1. A transaction ALONE does not prevent double-booking: two requests can
 *     both read "free" before either writes. The fix is a CONDITIONAL
 *     UPDATE — the check and the write are one SQL statement, so there is
 *     no window between them. The loser matches zero rows and fails.
 *  2. A UNIQUE constraint on bookings.seat_id is belt-and-braces: even a
 *     future code bug cannot create two bookings for one seat.
 *  3. On SQLite, `BEGIN IMMEDIATE` (see db.withTransaction) serialises
 *     writers, so the whole hold/confirm sequence is atomic even across
 *     separate processes. On Postgres the same code maps to
 *     `prisma.$transaction` + conditional `updateMany`.
 *
 * Rules enforced here (never in the client):
 * - A guest can hold/book at most their party size in seats.
 * - A hold lasts HOLD_MINUTES (default 5), timed by the SERVER clock.
 *   An expired hold is reclaimable by anyone, atomically, in the same
 *   conditional UPDATE that takes the seat.
 * - Confirm + book happen in ONE transaction: every held seat becomes
 *   booked together with the meal choice, or nothing does.
 * - VIP/assigned seats are locked: the guest only confirms them.
 * - A declined guest releases everything they held or booked.
 */
import { getDb, row, rows, withTransaction, nowIso } from "./db";
import { newId } from "./tokens";
import { getGuestById } from "./guests";
import { getEvent } from "./events";
import type { Guest, Seat } from "./types";

export const HOLD_MINUTES = Number(process.env.HOLD_MINUTES ?? 5);

export class BookingError extends Error {
  constructor(
    public code:
      | "SEAT_UNAVAILABLE"
      | "NO_VALID_HOLD"
      | "PARTY_LIMIT"
      | "GUEST_NOT_FOUND"
      | "GUEST_DECLINED"
      | "EVENT_NOT_FOUND"
      | "NOT_APPROVED"
      | "NOT_YOUR_SEAT",
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

function holdExpiryIso(): string {
  return new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString();
}

/** Release every expired hold in the event (cheap sweep, run on reads). */
export function sweepExpiredHolds(eventId: string): void {
  getDb()
    .prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL
       WHERE event_id = ? AND status = 'HELD' AND hold_expires_at <= ?`,
    )
    .run(eventId, nowIso());
}

/**
 * Hold one seat for a guest for HOLD_MINUTES.
 * Succeeds only if the seat is FREE, or its previous hold already expired
 * (reclaimed atomically in the same statement).
 */
export function holdSeat(
  guestId: string,
  seatId: string,
): { seat: Seat; holdExpiresAt: string } {
  const guest = getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  if (guest.status === "DECLINED") {
    throw new BookingError("GUEST_DECLINED", "This guest declined the invitation");
  }
  // Approval gate (v1.1): a guest who arrived through the general link
  // cannot book until the host approves them. Without this the dashboard's
  // Approve button was cosmetic — anyone from a spreading link could take
  // seats before the host had even seen their name.
  if (guest.source === "general" && !guest.approved) {
    throw new BookingError(
      "NOT_APPROVED",
      "The host hasn't approved this invitation yet",
    );
  }
  const event = getEvent(guest.eventId);
  if (!event) throw new BookingError("EVENT_NOT_FOUND", "Event not found");

  const expiresAt = holdExpiryIso();
  const result = withTransaction((tx) => {
    // Party limit: held (unexpired) + booked must stay below party size.
    const counts = row<{ n: number }>(
      tx
        .prepare(
          `SELECT COUNT(*) AS n FROM seats
           WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?)
             AND (status = 'BOOKED' OR (status = 'HELD' AND hold_expires_at > ?))`,
        )
        .get(guest.eventId, guestId, guestId, nowIso()),
    );
    if ((counts?.n ?? 0) >= guest.partySize) {
      throw new BookingError(
        "PARTY_LIMIT",
        `This invitation covers ${guest.partySize} seat(s)`,
      );
    }
    // Conditional update: the seat must be FREE, or HELD-but-expired.
    // One statement = no race window. The loser updates zero rows.
    const changed = tx
      .prepare(
        `UPDATE seats
         SET status = 'HELD', held_by_guest_id = ?, hold_expires_at = ?
         WHERE id = ? AND event_id = ?
           AND (status = 'FREE' OR (status = 'HELD' AND hold_expires_at <= ?))`,
      )
      .run(guestId, expiresAt, seatId, guest.eventId, nowIso()).changes;
    if (changed === 0) {
      throw new BookingError(
        "SEAT_UNAVAILABLE",
        "That seat was just taken — please pick another",
      );
    }
    const seatRow = row<Record<string, unknown>>(
      tx.prepare(`SELECT * FROM seats WHERE id = ?`).get(seatId),
    );
    if (!seatRow) throw new BookingError("SEAT_UNAVAILABLE", "Seat not found");
    return seatRow;
  });

  return {
    seat: {
      id: result.id as string,
      tableId: result.table_id as string,
      eventId: result.event_id as string,
      label: result.label as string,
      status: result.status as Seat["status"],
      heldByGuestId: (result.held_by_guest_id as string | null) ?? null,
      holdExpiresAt: (result.hold_expires_at as string | null) ?? null,
      bookedByGuestId: (result.booked_by_guest_id as string | null) ?? null,
    },
    holdExpiresAt: expiresAt,
  };
}

/** Release one hold the guest owns. */
export function releaseHold(guestId: string, seatId: string): void {
  getDb()
    .prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL
       WHERE id = ? AND held_by_guest_id = ? AND status = 'HELD'`,
    )
    .run(seatId, guestId);
}

/**
 * Confirm + book in ONE transaction. Every seat the guest holds (unexpired)
 * becomes booked together with the meal choice and note. Seats the host
 * already assigned to the guest (VIP: booked in advance) are confirmed in
 * place — their booking row just gets the meal. If any seat cannot be
 * booked, the whole confirmation rolls back.
 */
export function confirmBooking(
  guestId: string,
  meal: string | null,
  note: string | null,
): { seats: { tableLabel: string; seatLabel: string }[] } {
  const guest = getGuestById(guestId);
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
  const now = nowIso();

  return withTransaction((tx) => {
    const held = rows<Record<string, unknown>>(
      tx
        .prepare(
          `SELECT s.*, t.label AS table_label
           FROM seats s JOIN tables t ON t.id = s.table_id
           WHERE s.held_by_guest_id = ? AND s.status = 'HELD' AND s.hold_expires_at > ?`,
        )
        .all(guestId, now),
    );
    // VIP/assigned: seats the host already booked for this guest.
    const assigned = rows<Record<string, unknown>>(
      tx
        .prepare(
          `SELECT s.*, t.label AS table_label
           FROM seats s JOIN tables t ON t.id = s.table_id
           WHERE s.booked_by_guest_id = ? AND s.status = 'BOOKED'`,
        )
        .all(guestId),
    );
    if (held.length === 0 && assigned.length === 0) {
      throw new BookingError(
        "NO_VALID_HOLD",
        "Your hold expired — please pick a seat again",
      );
    }
    const insertBooking = tx.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const seats: { tableLabel: string; seatLabel: string }[] = [];
    for (const seat of held) {
      // Conditional update again: re-verify the hold is still ours and
      // unexpired, in the same statement that books it.
      const changed = tx
        .prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?
           WHERE id = ? AND status = 'HELD' AND held_by_guest_id = ? AND hold_expires_at > ?`,
        )
        .run(guestId, seat.id as string, guestId, now).changes;
      if (changed === 0) {
        throw new BookingError(
          "SEAT_UNAVAILABLE",
          "One of your seats was just taken — please pick again",
        );
      }
      insertBooking.run(newId(), guestId, seat.id as string, meal, now);
      seats.push({
        tableLabel: seat.table_label as string,
        seatLabel: seat.label as string,
      });
    }
    for (const seat of assigned) {
      tx.prepare(`UPDATE bookings SET meal = ? WHERE seat_id = ? AND guest_id = ?`).run(
        meal,
        seat.id as string,
        guestId,
      );
      seats.push({
        tableLabel: seat.table_label as string,
        seatLabel: seat.label as string,
      });
    }
    tx.prepare(
      `UPDATE guests SET status = 'CONFIRMED', meal = ?, note = ? WHERE id = ?`,
    ).run(meal, note, guestId);
    return { seats };
  });
}

/** "Can't make it" — releases holds and bookings, marks the guest declined. */
export function declineInvitation(guestId: string): void {
  const guest = getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  withTransaction((tx) => {
    tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE held_by_guest_id = ? OR booked_by_guest_id = ?`,
    ).run(guestId, guestId);
    tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    tx.prepare(`UPDATE guests SET status = 'DECLINED' WHERE id = ?`).run(guestId);
  });
}

/**
 * VIP assign — the host books a seat FOR a VIP guest in advance.
 * The seat is locked: the guest's link shows the reserved seat and they
 * only confirm + choose a meal (their mode becomes 'assigned').
 */
export function assignSeatToGuest(
  eventId: string,
  guestId: string,
  seatId: string,
): void {
  const guest = getGuestById(guestId);
  if (!guest || guest.eventId !== eventId) {
    throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  }
  withTransaction((tx) => {
    const changed = tx
      .prepare(
        `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?, held_by_guest_id = NULL, hold_expires_at = NULL
         WHERE id = ? AND event_id = ? AND status = 'FREE'`,
      )
      .run(guestId, seatId, eventId).changes;
    if (changed === 0) {
      throw new BookingError("SEAT_UNAVAILABLE", "That seat is not free");
    }
    tx.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, NULL, ?)`,
    ).run(newId(), guestId, seatId, nowIso());
    tx.prepare(
      `UPDATE guests SET mode = 'assigned', status = 'INVITED' WHERE id = ?`,
    ).run(guestId);
  });
}

/** Free a booked/reserved seat back to the hall (host action). */
export function unassignSeat(eventId: string, seatId: string): void {
  withTransaction((tx) => {
    const seat = row<{ booked_by_guest_id: string | null }>(
      tx
        .prepare(`SELECT booked_by_guest_id FROM seats WHERE id = ? AND event_id = ?`)
        .get(seatId, eventId),
    );
    tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE id = ? AND event_id = ?`,
    ).run(seatId, eventId);
    if (seat?.booked_by_guest_id) {
      tx.prepare(`DELETE FROM bookings WHERE seat_id = ?`).run(seatId);
    }
  });
}

/** Swap two guests' booked seats (both must hold the same seat count). */
export function swapGuestSeats(
  eventId: string,
  guestAId: string,
  guestBId: string,
): void {
  withTransaction((tx) => {
    const seatsA = rows<{ id: string }>(
      tx
        .prepare(
          `SELECT id FROM seats WHERE event_id = ? AND booked_by_guest_id = ? AND status = 'BOOKED'`,
        )
        .all(eventId, guestAId),
    );
    const seatsB = rows<{ id: string }>(
      tx
        .prepare(
          `SELECT id FROM seats WHERE event_id = ? AND booked_by_guest_id = ? AND status = 'BOOKED'`,
        )
        .all(eventId, guestBId),
    );
    if (seatsA.length === 0 || seatsA.length !== seatsB.length) {
      throw new BookingError(
        "NOT_YOUR_SEAT",
        "Both guests must hold the same number of booked seats to swap",
      );
    }
    const updateSeat = tx.prepare(
      `UPDATE seats SET booked_by_guest_id = ? WHERE id = ?`,
    );
    const updateBooking = tx.prepare(
      `UPDATE bookings SET guest_id = ? WHERE seat_id = ?`,
    );
    for (let i = 0; i < seatsA.length; i++) {
      updateSeat.run(guestBId, seatsA[i].id);
      updateBooking.run(guestBId, seatsA[i].id);
      updateSeat.run(guestAId, seatsB[i].id);
      updateBooking.run(guestAId, seatsB[i].id);
    }
  });
}

/**
 * One-click seating suggestions (v1: simple, explainable rules).
 * - Fill the emptiest tables first (spread guests evenly).
 * - Keep a party together on one table when possible.
 * - VIP/front tables are suggested for VIP guests only.
 * Returns at most one suggestion per unseated party.
 */
export function suggestSeating(eventId: string): {
  guestId: string;
  guestName: string;
  tableLabel: string;
  seatLabels: string[];
}[] {
  const db = getDb();
  sweepExpiredHolds(eventId);
  const unseated = rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT * FROM guests
         WHERE event_id = ? AND status = 'INVITED' AND mode = 'choose'
           AND id NOT IN (SELECT DISTINCT booked_by_guest_id FROM seats WHERE booked_by_guest_id IS NOT NULL)
         ORDER BY created_at`,
      )
      .all(eventId),
  );
  const tables = rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT t.*, COUNT(s.id) AS total,
                SUM(CASE WHEN s.status = 'FREE' THEN 1 ELSE 0 END) AS free
         FROM tables t JOIN seats s ON s.table_id = t.id
         WHERE t.event_id = ? AND t.vip = 0
         GROUP BY t.id ORDER BY free DESC, t.label`,
      )
      .all(eventId),
  );
  const suggestions: {
    guestId: string;
    guestName: string;
    tableLabel: string;
    seatLabels: string[];
  }[] = [];
  const usedFree = new Map<string, number>();
  for (const guest of unseated) {
    const partySize = guest.party_size as number;
    const table = tables.find((t) => {
      const remaining =
        (t.free as number) - (usedFree.get(t.id as string) ?? 0);
      return remaining >= partySize;
    });
    if (!table) continue;
    const freeSeats = rows<{ label: string }>(
      db
        .prepare(
          `SELECT label FROM seats WHERE table_id = ? AND status = 'FREE' ORDER BY CAST(label AS INTEGER)`,
        )
        .all(table.id as string),
    )
      .map((s) => s.label)
      .slice(usedFree.get(table.id as string) ?? 0)
      .slice(0, partySize);
    if (freeSeats.length < partySize) continue;
    usedFree.set(
      table.id as string,
      (usedFree.get(table.id as string) ?? 0) + partySize,
    );
    suggestions.push({
      guestId: guest.id as string,
      guestName: guest.name as string,
      tableLabel: table.label as string,
      seatLabels: freeSeats,
    });
  }
  return suggestions;
}
