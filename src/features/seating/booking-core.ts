/**
 * The booking engine — the heart of the product (row 3 (g), feature
 * boundaries).
 *
 * Moved verbatim from src/lib/booking.ts into the seating feature,
 * except the import paths below and the suggestSeating split (see
 * the SuggestContext section). The old path stays as a legacy
 * re-export shim. holdSeat / confirmBooking / swapGuestSeats and
 * every withTransaction callback are byte-identical — the money path
 * does not move, it only changes address.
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
 *     separate processes. On Postgres the same code runs through the
 *     raw `pg` Pool (src/lib/db.ts — no ORM, no Prisma anywhere in
 *     this codebase): one checked-out client per transaction, the
 *     same conditional UPDATEs, and guest-row locks
 *     (`SELECT ... FOR UPDATE`, lockGuestRow below). The races are
 *     proven on real Postgres by scripts/pg-race-booking.ts
 *     (`npm run test:pg-race`, CI `pg-race` job) — SQLite and pg-mem
 *     cannot prove them.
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
 * SAME-GUEST SERIALISATION (P0-2 + P0-3, Wave 5; S-1, full-team
 * round): the conditional UPDATE above only guards ONE seat. Two
 * concurrent requests for the SAME guest on DIFFERENT seats could
 * both read "0 held" and both succeed, exceeding party size — and a
 * decline landing between a hold/confirm's status check and its
 * transaction left a declined guest holding a seat (or confirmed
 * with no seats). So holdSeat, confirmBooking, declineInvitation,
 * changeSeatAndMeal, assignSeatToGuest, unassignSeat and
 * swapGuestSeats ALL take the guest's row lock FIRST inside their
 * transaction (lockGuestRow) and re-check status, approval and party
 * size there, under the lock. The lock serialises every operation on
 * one guest — whoever locks first wins, the other sees the committed
 * result — while different guests never block each other (different
 * rows). Lock order is always guest row first, then seats/bookings,
 * and when two guest rows are needed (swap) they are locked in
 * sorted guest-id order, so no deadlock between these functions.
 */

import { getDb, row, nowIso, type DbAdapter } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { getTableColumns } from "@/lib/migrations";

/**
 * Shared booking core (check5 god-file split): the guest-row lock,
 * the in-transaction gates, hold timing and the seatless-event test
 * every booking sibling builds on. Internal to the booking family —
 * booking.ts (the barrel) re-exports only the public API, so these
 * helpers never widen the feature surface. Bodies below are verbatim
 * from the former booking.ts; only `export` was added.
 */
// BookingError lives in shared error vocabulary (src/lib/error-codes.ts,
// step 0d); the migration re-export was deleted at row 3 step (l) once
// its last test importer re-pointed to shared (D-3B2-5).

/**
 * S-10: whether this database has bookings.event_id (migration 010).
 * Writers must tolerate a 000-only database: the migration-upgrade
 * tests build their fixtures on one — they run confirmBooking /
 * assignSeatToGuest before 010 exists (same rule as events.ts
 * door_mode, which reads getTableColumns before writing). When the
 * column is missing the booking is written the old way (event_id
 * NULL); 010 backfills it when it lands. One PRAGMA /
 * information_schema read per booking transaction — the booking
 * itself is the expensive part.
 */
export async function bookingsHasEventId(tx: DbAdapter): Promise<boolean> {
  return (await getTableColumns(tx, "bookings")).includes("event_id");
}

export const HOLD_MINUTES = Number(process.env.HOLD_MINUTES ?? 5);

export function holdExpiryIso(): string {
  return new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString();
}

/** The guest fields the in-transaction guards need, read under lock. */
export interface LockedGuest {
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
export async function lockGuestRow(tx: DbAdapter, guestId: string): Promise<LockedGuest> {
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
export function assertGuestCanBook(locked: LockedGuest): void {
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
 * Phase 3 (M3/M4): does this event have any tables? A no-hall event
 * has zero tables by construction (insertEventRows fans out an empty
 * layout), so a zero count IS the seatless test — no flag to disagree
 * with the data. Read on the caller's adapter (inside the transaction
 * when one is active), never from a stale pre-transaction read.
 */
export async function eventHasNoTables(db: DbAdapter, eventId: string): Promise<boolean> {
  const r = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`)
      .get(eventId),
  );
  return (r?.n ?? 0) === 0;
}
