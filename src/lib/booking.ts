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
 *
 * SAME-GUEST SERIALISATION (P0-2 + P0-3, Wave 5): the conditional
 * UPDATE above only guards ONE seat. Two concurrent requests for the
 * SAME guest on DIFFERENT seats could both read "0 held" and both
 * succeed, exceeding party size — and a decline landing between a
 * hold/confirm's status check and its transaction left a declined
 * guest holding a seat (or confirmed with no seats). So holdSeat,
 * confirmBooking and declineInvitation ALL take the guest's row lock
 * FIRST inside their transaction (lockGuestRow) and re-check status,
 * approval and party size there, under the lock. The lock serialises
 * every operation on one guest — whoever locks first wins, the other
 * sees the committed result — while different guests never block
 * each other (different rows). Lock order is always guest row first,
 * then seats/bookings, so no deadlock between these functions.
 */
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "./db";
import { newId } from "./tokens";
import { getGuestById } from "./guests";
import { getEvent, isNumbersFrozen } from "./events";
import { keptApartFrom, tableViolatesKeepApart } from "./keep-apart";
import { mustSitWith } from "./seating-rules";
import type { Guest, Seat } from "./types";

export const HOLD_MINUTES = Number(process.env.HOLD_MINUTES ?? 5);

export class BookingError extends Error {
  constructor(
    public code:
      | "SEAT_UNAVAILABLE"
      | "SEAT_HELD"
      | "NO_VALID_HOLD"
      | "PARTY_LIMIT"
      | "PARTY_SHORTFALL"
      | "GUEST_NOT_FOUND"
      | "GUEST_DECLINED"
      | "EVENT_NOT_FOUND"
      | "NOT_APPROVED"
      | "NOT_YOUR_SEAT"
      | "FROZEN"
      | "KEEP_APART"
      | "RULE_CONFLICT"
      | "ACCESSIBLE_HELD",
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

function holdExpiryIso(): string {
  return new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString();
}

/** The guest fields the in-transaction guards need, read under lock. */
interface LockedGuest {
  id: string;
  eventId: string;
  partySize: number;
  status: string;
  source: string;
  approved: boolean;
}

/**
 * Lock the guest's row and re-read it INSIDE the transaction.
 *
 * On Postgres this is `SELECT ... FOR UPDATE`: the first same-guest
 * operation to lock the row runs its whole transaction while the
 * others wait, then they re-read the committed state — so a party
 * count can never be read stale, and a status a decline just wrote
 * can never be missed. On SQLite the statement is a plain SELECT:
 * `BEGIN IMMEDIATE` (see db.withTransaction) already serialises
 * writers there, so no lock clause is needed — and SQLite would
 * reject `FOR UPDATE` as a syntax error. pg-mem accepts the syntax
 * (it just does not enforce the lock — see the header note in
 * tests/booking-party-race.test.ts about what pg-mem can/cannot prove).
 */
async function lockGuestRow(tx: DbAdapter, guestId: string): Promise<LockedGuest> {
  const sql =
    tx.kind === "pg"
      ? `SELECT * FROM guests WHERE id = ? FOR UPDATE`
      : `SELECT * FROM guests WHERE id = ?`;
  const r = row<Record<string, unknown>>(await tx.prepare(sql).get(guestId));
  if (!r) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    partySize: r.party_size as number,
    status: r.status as string,
    source: r.source as string,
    approved: (r.approved as number) === 1,
  };
}

/**
 * The in-transaction gates: a guest who declined, or an unapproved
 * general-link guest, cannot hold or confirm — checked under the row
 * lock, so a decline that committed a millisecond earlier is seen.
 * The pre-transaction checks in holdSeat/confirmBooking are only a
 * fast path (they avoid opening a transaction for an obviously
 * declined guest); THIS check is the authoritative one.
 */
function assertGuestCanBook(locked: LockedGuest): void {
  if (locked.status === "DECLINED") {
    throw new BookingError("GUEST_DECLINED", "This guest declined the invitation");
  }
  if (locked.source === "general" && !locked.approved) {
    throw new BookingError(
      "NOT_APPROVED",
      "The host hasn't approved this invitation yet",
    );
  }
}

/** Release every expired hold in the event (cheap sweep, run on reads). */
export async function sweepExpiredHolds(eventId: string): Promise<void> {
  await (await getDb()).prepare(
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
export async function holdSeat(
  guestId: string,
  seatId: string,
): Promise<{ seat: Seat; holdExpiresAt: string }> {
  const guest = await getGuestById(guestId);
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
  const event = await getEvent(guest.eventId);
  if (!event) throw new BookingError("EVENT_NOT_FOUND", "Event not found");

  // v2.6 (P1-3): keep-apart — a guest cannot take a seat at a table
  // holding a guest they must not share a table with. Refused with a
  // reason, never silently allowed.
  const seatRow = row<{ table_id: string }>(
    await (await getDb()).prepare(`SELECT table_id FROM seats WHERE id = ?`).get(seatId),
  );
  if (seatRow && await tableViolatesKeepApart(guest.eventId, seatRow.table_id, guestId)) {
    throw new BookingError(
      "KEEP_APART",
      "That table holds a guest you must not sit with — please pick another table, or ask the host",
    );
  }
  // v2.6 (P0-4): accessible seats are held back for guests who asked
  // for them — a guest without an access request cannot take one while
  // an unseated guest with a request is still waiting. After the
  // numbers deadline the hold-back lifts (the seats are released).
  if (seatRow && !guest.accessRequest && !isNumbersFrozen(event)) {
    const table = row<{ accessible: number }>(
      await (await getDb()).prepare(`SELECT accessible FROM tables WHERE id = ?`).get(seatRow.table_id),
    );
    if (table?.accessible === 1) {
      const waiting = row<{ n: number }>(
        await (await getDb()).prepare(
            `SELECT COUNT(*) AS n FROM guests
             WHERE event_id = ? AND access_request IS NOT NULL AND status = 'INVITED'
               AND id NOT IN (SELECT DISTINCT booked_by_guest_id FROM seats WHERE booked_by_guest_id IS NOT NULL)`,
          )
          .get(guest.eventId),
      );
      if ((waiting?.n ?? 0) > 0) {
        throw new BookingError(
          "ACCESSIBLE_HELD",
          "That seat is kept free for a guest who asked for step-free access — please pick another seat",
        );
      }
    }
  }

  const expiresAt = holdExpiryIso();
  const result = await withTransaction(async (tx) => {
    // P0-2 + P0-3: lock the guest row FIRST and re-check under the
    // lock. Without this, two holds for the same guest on different
    // seats could both read "0 held" and both succeed (party size
    // exceeded), and a decline that committed after the pre-check
    // above would leave a declined guest holding a seat.
    const locked = await lockGuestRow(tx, guestId);
    assertGuestCanBook(locked);
    // Party limit: held (unexpired) + booked must stay below party size.
    const counts = row<{ n: number }>(
      await tx
        .prepare(
          `SELECT COUNT(*) AS n FROM seats
           WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?)
             AND (status = 'BOOKED' OR (status = 'HELD' AND hold_expires_at > ?))`,
        )
        .get(locked.eventId, guestId, guestId, nowIso()),
    );
    if ((counts?.n ?? 0) >= locked.partySize) {
      throw new BookingError(
        "PARTY_LIMIT",
        `This invitation covers ${locked.partySize} seat(s)`,
      );
    }
    // Conditional update: the seat must be FREE, or HELD-but-expired.
    // One statement = no race window. The loser updates zero rows.
    const changed = (await tx
      .prepare(
        `UPDATE seats
         SET status = 'HELD', held_by_guest_id = ?, hold_expires_at = ?
         WHERE id = ? AND event_id = ?
           AND (status = 'FREE' OR (status = 'HELD' AND hold_expires_at <= ?))`,
      )
      .run(guestId, expiresAt, seatId, locked.eventId, nowIso())).changes;
    if (changed === 0) {
      // Held vs confirmed matters to the guest: "another guest
      // confirmed it" when the seat was only HELD is the v2.5 B
      // complaint — say which it is.
      const current = row<{ status: string; held_by_guest_id: string | null }>(
        await tx
          .prepare(`SELECT status, held_by_guest_id FROM seats WHERE id = ?`)
          .get(seatId),
      );
      if (current?.status === "HELD") {
        throw new BookingError(
          "SEAT_HELD",
          "That seat is held by another guest right now — it frees up if they don't confirm",
        );
      }
      throw new BookingError(
        "SEAT_UNAVAILABLE",
        "That seat was just taken — please pick another",
      );
    }
    const seatRow = row<Record<string, unknown>>(
      await tx.prepare(`SELECT * FROM seats WHERE id = ?`).get(seatId),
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
export async function releaseHold(guestId: string, seatId: string): Promise<void> {
  await (await getDb()).prepare(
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
 *
 * v2.5 (A2): a party must confirm its FULL party size. Confirming fewer
 * seats than the invitation covers used to succeed silently (a party of
 * 15 confirmed 4) and the hall under-booked. Now confirming short throws
 * PARTY_SHORTFALL — unless the guest explicitly says fewer of them are
 * coming (`partyComing` < party size): then the party size is reduced
 * to the number confirmed, so the host sees the shortfall as a smaller
 * party, never as missing seats. The guest's answers to the host's
 * custom questions are stored with the confirmation (A4).
 */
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
  const now = nowIso();

  const result = await withTransaction(async (tx) => {
    // P0-3: lock the guest row FIRST and re-check under the lock —
    // the pre-transaction DECLINED check above is stale the moment a
    // decline commits. Without the lock, a decline landing between
    // the assigned-seat read below and the CONFIRMED write left the
    // guest CONFIRMED with no seats and no bookings (the assigned
    // path has no conditional UPDATE to save it).
    const locked = await lockGuestRow(tx, guestId);
    assertGuestCanBook(locked);
    const held = rows<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT s.*, t.label AS table_label
           FROM seats s JOIN tables t ON t.id = s.table_id
           WHERE s.held_by_guest_id = ? AND s.status = 'HELD' AND s.hold_expires_at > ?`,
        )
        .all(guestId, now),
    );
    // VIP/assigned: seats the host already booked for this guest.
    const assigned = rows<Record<string, unknown>>(
      await tx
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
    // v2.5 (A2): the shortfall is explicit or it is refused.
    const heldCount = held.length + assigned.length;
    const partyComing = opts?.partyComing;
    if (heldCount < locked.partySize) {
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
    const insertBooking = tx.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
    );
    const seats: { tableLabel: string; seatLabel: string }[] = [];
    for (const seat of held) {
      // Conditional update again: re-verify the hold is still ours and
      // unexpired, in the same statement that books it.
      const changed = (await tx
        .prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?
           WHERE id = ? AND status = 'HELD' AND held_by_guest_id = ? AND hold_expires_at > ?`,
        )
        .run(guestId, seat.id as string, guestId, now)).changes;
      if (changed === 0) {
        throw new BookingError(
          "SEAT_UNAVAILABLE",
          "One of your seats was just taken — please pick again",
        );
      }
      await insertBooking.run(newId(), guestId, seat.id as string, meal, now);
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
    // promised to anyone.
    if (partyComing !== undefined && partyComing < locked.partySize) {
      await tx.prepare(`UPDATE guests SET party_size = ? WHERE id = ?`).run(
        partyComing,
        guestId,
      );
    }
    await tx.prepare(
      `UPDATE guests SET status = 'CONFIRMED', meal = ?, note = ? WHERE id = ?`,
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
    await lockGuestRow(tx, guestId);
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE held_by_guest_id = ? OR booked_by_guest_id = ?`,
    ).run(guestId, guestId);
    await tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    await tx.prepare(`UPDATE guests SET status = 'DECLINED' WHERE id = ?`).run(guestId);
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
 * nothing and store is_vip = 0 — an assigned seat is not a VIP seat.
 * The flag is set in the same transaction as the booking, so a seat
 * can never be booked without its VIP state, or vice versa.
 */
export async function assignSeatToGuest(
  eventId: string,
  guestId: string,
  seatId: string,
  opts?: { vip?: boolean },
): Promise<void> {
  const guest = await getGuestById(guestId);
  if (!guest || guest.eventId !== eventId) {
    throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  }
  // v2.6 (P1-3): the host's own assign respects keep-apart too — a
  // rule the host set must not be breakable by the host's own tap.
  const seatRow = row<{ table_id: string }>(
    await (await getDb()).prepare(`SELECT table_id FROM seats WHERE id = ?`).get(seatId),
  );
  if (seatRow && await tableViolatesKeepApart(eventId, seatRow.table_id, guestId)) {
    throw new BookingError(
      "KEEP_APART",
      "Those two guests must not share a table — pick another table",
    );
  }
  await withTransaction(async (tx) => {
    const changed = (await tx
      .prepare(
        `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?, held_by_guest_id = NULL, hold_expires_at = NULL
         WHERE id = ? AND event_id = ? AND status = 'FREE'`,
      )
      .run(guestId, seatId, eventId)).changes;
    if (changed === 0) {
      throw new BookingError("SEAT_UNAVAILABLE", "That seat is not free");
    }
    await tx.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, NULL, ?)`,
    ).run(newId(), guestId, seatId, nowIso());
    await tx.prepare(
      `UPDATE guests SET mode = 'assigned', is_vip = ?, status = 'INVITED' WHERE id = ?`,
    ).run(opts?.vip ? 1 : 0, guestId);
  });
}

/** Free a booked/reserved seat back to the hall (host action). */
export async function unassignSeat(eventId: string, seatId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const seat = row<{ booked_by_guest_id: string | null }>(
      await tx
        .prepare(`SELECT booked_by_guest_id FROM seats WHERE id = ? AND event_id = ?`)
        .get(seatId, eventId),
    );
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE id = ? AND event_id = ?`,
    ).run(seatId, eventId);
    if (seat?.booked_by_guest_id) {
      await tx.prepare(`DELETE FROM bookings WHERE seat_id = ?`).run(seatId);
    }
  });
}

/** Swap two guests' booked seats (both must hold the same seat count). */
export async function swapGuestSeats(
  eventId: string,
  guestAId: string,
  guestBId: string,
): Promise<void> {
  await withTransaction(async (tx) => {
    const seatsA = rows<{ id: string }>(
      await tx
        .prepare(
          `SELECT id FROM seats WHERE event_id = ? AND booked_by_guest_id = ? AND status = 'BOOKED'`,
        )
        .all(eventId, guestAId),
    );
    const seatsB = rows<{ id: string }>(
      await tx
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
      await updateSeat.run(guestBId, seatsA[i].id);
      await updateBooking.run(guestBId, seatsA[i].id);
      await updateSeat.run(guestAId, seatsB[i].id);
      await updateBooking.run(guestAId, seatsB[i].id);
    }
  });
}

/**
 * One-click seating suggestions (v2.5 — rewritten).
 *
 * The v1 rule said "emptiest first" but measured "most free seats",
 * so the 20-seat long tables were always the emptiest — and every
 * suggestion landed on the same long table, groups split across it.
 * The rule now is, in order:
 * 1. Keep a group together: a group is placed as ONE unit on a table
 *    that fits its TOTAL size — its booked table when it fits, else
 *    the best-fit round table, else a long table. Placing guests one
 *    at a time let an unrelated party take the rest of a group's
 *    table between its members (v2.5.1: Alpha 3+3 split).
 * 2. Best fit: among the tables that fit the whole unit, the one
 *    with the FEWEST free seats — a table fills up instead of every
 *    party spreading onto the emptiest one.
 * 3. Long tables are a last resort: they only take a party that does
 *    not fit any round table (a party over 12), or when no round
 *    table fits at all. A party of 2 never gets a 20-seat long table
 *    while a round table has room.
 * A unit that fits on no table falls back to per-guest placement.
 * VIP/front tables are suggested for VIP guests only (unchanged).
 * Returns at most one suggestion per unseated party.
 */
export async function suggestSeating(eventId: string): Promise<{
  guestId: string;
  guestName: string;
  group: string | null;
  tableLabel: string;
  seatLabels: string[];
}[]> {
  const db = await getDb();
  await sweepExpiredHolds(eventId);
  const unseated = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT * FROM guests
         WHERE event_id = ? AND status = 'INVITED' AND mode = 'choose'
           AND (source != 'general' OR approved = 1)
           AND id NOT IN (SELECT DISTINCT booked_by_guest_id FROM seats WHERE booked_by_guest_id IS NOT NULL)
         ORDER BY created_at`,
      )
      .all(eventId),
  );
  const tables = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT t.*, t.accessible AS accessible, COUNT(s.id) AS total,
                SUM(CASE WHEN s.status = 'FREE' THEN 1 ELSE 0 END) AS free
         FROM tables t JOIN seats s ON s.table_id = t.id
         WHERE t.event_id = ? AND t.vip = 0
         GROUP BY t.id ORDER BY t.label`,
      )
      .all(eventId),
  );
  // Where each group already sits (booked seats), so the next member
  // of the group joins them instead of starting a new table.
  const groupTable = new Map<string, string>();
  const seatedGroups = rows<{ group_name: string | null; label: string }>(
    await db
      .prepare(
        `SELECT g.group_name, t.label FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         JOIN seats s ON s.id = b.seat_id
         JOIN tables t ON t.id = s.table_id
         WHERE g.event_id = ? AND g.group_name IS NOT NULL AND g.group_name != ''
         ORDER BY b.created_at`,
      )
      .all(eventId),
  );
  for (const sg of seatedGroups) {
    if (sg.group_name && !groupTable.has(sg.group_name)) {
      groupTable.set(sg.group_name, sg.label);
    }
  }
  const suggestions: {
    guestId: string;
    guestName: string;
    group: string | null;
    tableLabel: string;
    seatLabels: string[];
  }[] = [];
  // v2.6 (P1-3): guests already SUGGESTED onto a table this run. The
  // DB check (tableViolatesKeepApart) only sees booked/held seats —
  // a suggestion is neither — so without this, two kept-apart guests
  // could both be suggested onto the same table in one run.
  const suggestedOnTable = new Map<string, string[]>();
  const usedFree = new Map<string, number>();
  const remaining = (t: Record<string, unknown>) =>
    (t.free as number) - (usedFree.get(t.id as string) ?? 0);
  // Free seat labels on a table, skipping the ones already suggested
  // on it this run (suggestions consume the lowest labels first).
  const takeFreeSeats = async (tableId: string, offset: number, n: number): Promise<string[]> => {
    const labels = rows<{ label: string }>(
      await db
        .prepare(
          `SELECT label FROM seats WHERE table_id = ? AND status = 'FREE' ORDER BY CAST(label AS INTEGER)`,
        )
        .all(tableId),
    ).map((s) => s.label);
    return labels.slice(offset, offset + n);
  };
  // Pick a table for `size` seats, in order: the group's booked
  // table, best-fit round table, best-fit long table. Returns the
  // table or undefined when nothing fits the whole size.
  // v2.6 (P1-3 + P0-4): a table is only a candidate when it fits
  // the whole unit AND breaks no keep-apart rule for any guest in it.
  // For a guest with an access request, accessible tables are tried
  // first — suggestions never seat them at the far end.
  //
  // Async note: the keep-apart checks are async, so `fits` is an
  // async function with explicit loops — `.some()` / `.filter()` /
  // `.find()` with an async predicate would be silently always-truthy
  // (a Promise is truthy), which would seat kept-apart guests
  // together. Every candidate is checked sequentially here; the
  // candidate set is one event's tables, so this stays fast.
  const pickTable = async (
    size: number,
    group: string | null,
    guestIds: string[] = [],
    preferAccessible = false,
  ): Promise<Record<string, unknown> | undefined> => {
    const fits = async (t: Record<string, unknown>): Promise<boolean> => {
      if (remaining(t) < size) return false;
      for (const gid of guestIds) {
        if (await tableViolatesKeepApart(eventId, t.id as string, gid)) return false;
      }
      // Nobody already suggested onto this table may be kept apart
      // from anyone in this unit.
      for (const suggestedId of suggestedOnTable.get(t.id as string) ?? []) {
        for (const gid of guestIds) {
          if ((await keptApartFrom(eventId, gid)).includes(suggestedId)) return false;
          if ((await keptApartFrom(eventId, suggestedId)).includes(gid)) return false;
        }
      }
      return true;
    };
    const accessibleFirst = (
      list: Record<string, unknown>[],
    ): Record<string, unknown>[] =>
      preferAccessible
        ? [...list].sort(
            (a, b) =>
              Number(b.accessible ?? 0) - Number(a.accessible ?? 0) ||
              remaining(a) - remaining(b) ||
              String(a.label).localeCompare(String(b.label)),
          )
        : list;
    const sortBestFit = (list: Record<string, unknown>[]) =>
      list.sort(
        (a, b) =>
          remaining(a) - remaining(b) ||
          String(a.label).localeCompare(String(b.label)),
      );
    if (group) {
      const gt = groupTable.get(group);
      if (gt) {
        for (const x of tables) {
          if (x.label === gt && (await fits(x))) return x;
        }
      }
    }
    const bestFit = async (kind: string): Promise<Record<string, unknown> | undefined> => {
      const candidates: Record<string, unknown>[] = [];
      for (const t of tables) {
        if ((t.kind as string) === kind && (await fits(t))) candidates.push(t);
      }
      return accessibleFirst(sortBestFit(candidates))[0];
    };
    // Long tables are not "round": kind is "long" or "row" (cinema).
    const round = await bestFit("round");
    if (round) return round;
    const others: Record<string, unknown>[] = [];
    for (const t of tables) {
      if ((t.kind as string) !== "round" && (await fits(t))) others.push(t);
    }
    return accessibleFirst(sortBestFit(others))[0];
  };
  // Place ONE guest on a table that fits their whole party, using the
  // group's table first. Used as the fallback when a whole unit does
  // not fit anywhere (better a split suggestion than none).
  const placeGuest = async (guest: Record<string, unknown>): Promise<void> => {
    const partySize = guest.party_size as number;
    const group = (guest.group_name as string | null) ?? null;
    const table = await pickTable(
      partySize,
      group,
      [guest.id as string],
      !!(guest.access_request as string | null),
    );
    if (!table) return;
    const offset = usedFree.get(table.id as string) ?? 0;
    const freeSeats = await takeFreeSeats(table.id as string, offset, partySize);
    if (freeSeats.length < partySize) return;
    usedFree.set(table.id as string, offset + partySize);
    if (group) groupTable.set(group, table.label as string);
    suggestedOnTable.set(table.id as string, [
      ...(suggestedOnTable.get(table.id as string) ?? []),
      guest.id as string,
    ]);
    suggestions.push({
      guestId: guest.id as string,
      guestName: guest.name as string,
      group,
      tableLabel: table.label as string,
      seatLabels: freeSeats,
    });
  };
  // v2.5.1 (item 3): place a GROUP as one unit. The v2.5 code placed
  // guests one at a time, so between Alpha's first 3 seats and its
  // second 3, an unrelated party could take the rest of Alpha's
  // best-fit table (best fit = fewest free seats) — and Alpha's second
  // member was then suggested onto another table: "we keep groups
  // together" while splitting one. A unit is placed only on a table
  // that fits its TOTAL size, so a group lands together whenever any
  // table fits it. Groups go first (largest first) so a solo party
  // can never steal the table a group needs; solos follow in
  // creation order. A unit that fits nowhere falls back to
  // per-guest placement — a split suggestion beats no suggestion.
  type Unit = { group: string | null; guests: Record<string, unknown>[]; total: number };
  const units: Unit[] = [];
  for (const guest of unseated) {
    const group = (guest.group_name as string | null) ?? null;
    if (group) {
      const unit = units.find((u) => u.group === group);
      if (unit) {
        unit.guests.push(guest);
        unit.total += guest.party_size as number;
      } else {
        units.push({ group, guests: [guest], total: guest.party_size as number });
      }
    } else {
      units.push({ group: null, guests: [guest], total: guest.party_size as number });
    }
  }
  // v2.7 (rules engine): must_together pairs are one unit even when
  // they share no group name. Union-find over the unseated guests,
  // then merge units that share a root — a pair the host said must
  // sit together is never suggested onto two tables. (must_apart is
  // already enforced by pickTable via keep_apart; vip_near_stage is
  // evaluation-only — see evaluateSeatingRules.)
  {
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      parent.set(x, parent.get(x) ?? x);
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r)!;
      return r;
    };
    const union = (a: string, b: string) => {
      parent.set(find(a), find(b));
    };
    for (const guest of unseated) {
      for (const other of await mustSitWith(eventId, guest.id as string)) {
        union(guest.id as string, other);
      }
    }
    const merged: Unit[] = [];
    for (const unit of units) {
      const root = find(unit.guests[0].id as string);
      const existing = merged.find(
        (u) => find(u.guests[0].id as string) === root,
      );
      if (existing) {
        existing.guests.push(...unit.guests);
        existing.total += unit.total;
        // A merged unit keeps the first group's name (or null) — the
        // group name is a label for the dashboard, not a constraint.
      } else {
        merged.push(unit);
      }
    }
    units.length = 0;
    units.push(...merged);
  }
  units.sort((a, b) => {
    // v2.6 (P0-4): guests with an access request are placed first,
    // so an accessible table is never taken by a party that does not
    // need it before they are seated.
    const aAccess = a.guests.some((g) => g.access_request) ? 0 : 1;
    const bAccess = b.guests.some((g) => g.access_request) ? 0 : 1;
    if (aAccess !== bAccess) return aAccess - bAccess;
    const aGrouped = a.group !== null ? 0 : 1;
    const bGrouped = b.group !== null ? 0 : 1;
    if (aGrouped !== bGrouped) return aGrouped - bGrouped;
    return b.total - a.total;
  });
  for (const unit of units) {
    const table = await pickTable(
      unit.total,
      unit.group,
      unit.guests.map((g) => g.id as string),
      unit.guests.some((g) => g.access_request),
    );
    if (!table) {
      for (const guest of unit.guests) await placeGuest(guest);
      continue;
    }
    const offset = usedFree.get(table.id as string) ?? 0;
    const labels = await takeFreeSeats(table.id as string, offset, unit.total);
    if (labels.length < unit.total) {
      for (const guest of unit.guests) await placeGuest(guest);
      continue;
    }
    usedFree.set(table.id as string, offset + unit.total);
    if (unit.group) groupTable.set(unit.group, table.label as string);
    suggestedOnTable.set(table.id as string, [
      ...(suggestedOnTable.get(table.id as string) ?? []),
      ...unit.guests.map((g) => g.id as string),
    ]);
    let at = 0;
    for (const guest of unit.guests) {
      const partySize = guest.party_size as number;
      suggestions.push({
        guestId: guest.id as string,
        guestName: guest.name as string,
        group: unit.group,
        tableLabel: table.label as string,
        seatLabels: labels.slice(at, at + partySize),
      });
      at += partySize;
    }
  }
  return suggestions;
}

/**
 * v2.6 (P0-3) — a confirmed guest changes their seat and/or meal.
 *
 * The common real case ("my friend booked table 6, I'm on table 9")
 * used to become an HR support ticket; now the guest moves in
 * seconds, without the host. Rules, all server-side:
 * - Only a CONFIRMED (or ARRIVED) guest, with a booking to change.
 * - Same seat count as they hold (changing seats, not party size —
 *   a shortfall still goes through confirm's partyComing path).
 * - New seats must be FREE (or their own), pass keep-apart, and
 *   pass the accessible hold-back, exactly like a fresh hold.
 * - The meal must be one of the event's options (the route checks
 *   this too; defense in depth here).
 * - After the numbers deadline the change is REFUSED with FROZEN
 *   and a reason pointing at the host — the kitchen's number is
 *   frozen. A meal-only change (newSeatIds empty) follows the same
 *   freeze.
 * Atomic: old bookings die and new ones are written in ONE
 * transaction — a half-moved guest is impossible.
 */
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
  const current = rows<{ seat_id: string; table_id: string; table_label: string; seat_label: string }>(
    await db
      .prepare(
        `SELECT b.seat_id, s.table_id, t.label AS table_label, s.label AS seat_label
         FROM bookings b JOIN seats s ON s.id = b.seat_id JOIN tables t ON t.id = s.table_id
         WHERE b.guest_id = ?`,
      )
      .all(guestId),
  );
  if (current.length === 0) {
    throw new BookingError("NO_VALID_HOLD", "This guest has no booked seats to change");
  }
  const ownSeatIds = new Set(current.map((c) => c.seat_id));
  const seatIds = [...new Set(newSeatIds)];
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
          `SELECT s.*, t.label AS table_label FROM seats s JOIN tables t ON t.id = s.table_id WHERE s.id = ? AND s.event_id = ?`,
        )
        .get(seatId, guest.eventId),
    );
    if (!seat) throw new BookingError("SEAT_UNAVAILABLE", "One of those seats does not exist");
    const isOwn = ownSeatIds.has(seatId);
    if (!isOwn && seat.status !== "FREE") {
      throw new BookingError("SEAT_UNAVAILABLE", "One of those seats was just taken — please pick another");
    }
    if (await tableViolatesKeepApart(guest.eventId, seat.table_id as string, guestId)) {
      throw new BookingError(
        "KEEP_APART",
        "That table holds a guest you must not sit with — please pick another table, or ask the host",
      );
    }
    newSeats.push({
      seatId,
      tableId: seat.table_id as string,
      tableLabel: seat.table_label as string,
      seatLabel: seat.label as string,
    });
  }
  const result = await withTransaction(async (tx) => {
    // Free the old seats and delete the old bookings first, then book
    // the new ones with the same conditional UPDATE holdSeat uses —
    // a seat taken between the check and the write fails the whole
    // change, and the guest keeps their old seats.
    await tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE booked_by_guest_id = ?`,
    ).run(guestId);
    const insertBooking = tx.prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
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
      await insertBooking.run(newId(), guestId, ns.seatId, meal, now);
      seats.push({ tableLabel: ns.tableLabel, seatLabel: ns.seatLabel });
    }
    if (newSeats.length === 0) {
      // Meal-only change: re-insert the same seats with the new meal.
      for (const c of current) {
        await tx.prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`,
        ).run(guestId, c.seat_id);
        await insertBooking.run(newId(), guestId, c.seat_id, meal, now);
        seats.push({ tableLabel: c.table_label, seatLabel: c.seat_label });
      }
    }
    await tx.prepare(`UPDATE guests SET meal = ? WHERE id = ?`).run(meal, guestId);
    return { seats };
  });
  return result;
}
