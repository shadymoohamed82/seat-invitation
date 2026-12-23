/** Guest hold path: holdSeat + releaseHold (verbatim from booking.ts). */
import { getDb, row, withTransaction, nowIso } from "@/lib/db";
import { BookingError } from "@/lib/error-codes";
import { getGuestById } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { isNumbersFrozen } from "@/lib/shared/numbers-deadline";
import type { Seat } from "@/lib/types";
import { assertGuestCanBook, assertSeatEligible, holdExpiryIso, lockGuestRow } from "./booking-core";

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

  // ONE eligibility guard (booking-core): separated hall,
  // keep-apart and the accessible hold-back — the same rule set
  // host assign, host swap and guest seat-change now enforce.
  // The accessible hold-back lifts after the numbers deadline.
  // Tenant scope (Inventory33): the seat read is scoped to the
  // guest's own event — the seat-pick/booking-change precedent.
  // Unscoped, probing another event's seat id answered from that
  // event's table (WRONG_HALL / ACCESSIBLE_HELD) and, below, its
  // held state (SEAT_HELD), while a nonexistent id answered
  // SEAT_UNAVAILABLE: a cross-tenant oracle. A foreign seat now
  // takes exactly the nonexistent-seat path.
  const seatRow = row<{ table_id: string }>(
    await (await getDb())
      .prepare(`SELECT table_id FROM seats WHERE id = ? AND event_id = ?`)
      .get(seatId, guest.eventId),
  );
  if (seatRow) {
    await assertSeatEligible(await getDb(), {
      eventId: guest.eventId,
      guestId,
      guestSectionId: guest.sectionId,
      guestAccessRequest: guest.accessRequest,
      tableId: seatRow.table_id,
      sectionsOn: !!event.hallSections,
      audience: "guest",
      checkAccessible: !isNumbersFrozen(event),
    });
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
    // S-22 (idempotent re-hold): the guest already holds THIS seat
    // with an unexpired hold — e.g. the first hold committed but its
    // response was lost (cold start / dropped connection, the S-21
    // loss mode), and the guest tapped again. Answer success with the
    // ORIGINAL expiry instead of PARTY_LIMIT: the seat is already
    // theirs, and the expiry is NOT extended, so a client can never
    // stretch a hold by re-tapping. Checked under the lock, before
    // the party-limit count (which would count this very seat).
    const own = row<{ status: string; held_by_guest_id: string | null; hold_expires_at: string | null }>(
      await tx
        .prepare(`SELECT status, held_by_guest_id, hold_expires_at FROM seats WHERE id = ? AND event_id = ?`)
        .get(seatId, locked.eventId),
    );
    if (
      own?.status === "HELD" &&
      own.held_by_guest_id === guestId &&
      own.hold_expires_at !== null &&
      own.hold_expires_at > nowIso()
    ) {
      const seatRow = row<Record<string, unknown>>(
        await tx.prepare(`SELECT * FROM seats WHERE id = ?`).get(seatId),
      );
      if (!seatRow) throw new BookingError("SEAT_UNAVAILABLE", "Seat not found");
      return seatRow;
    }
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
      // Scoped like the reads above: SEAT_HELD describes a seat of
      // THIS event only — a foreign seat must not confirm it exists
      // or that someone holds it (Inventory33 oracle).
      const current = row<{ status: string; held_by_guest_id: string | null }>(
        await tx
          .prepare(`SELECT status, held_by_guest_id FROM seats WHERE id = ? AND event_id = ?`)
          .get(seatId, locked.eventId),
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
    // S-22: the expiry comes from the row, not the fresh value above:
    // a re-hold of the guest's own seat returns the ORIGINAL expiry
    // (never extended), so the two fields always agree.
    holdExpiresAt: (result.hold_expires_at as string | null) ?? expiresAt,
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
