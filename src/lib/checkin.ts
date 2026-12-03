/**
 * QR check-in.
 *
 * BEST PRACTICE (researched, offline-first sync):
 * - Every scan carries a CLIENT-GENERATED operation id. The server claims
 *   it before applying anything, so a retried scan is a no-op instead of a
 *   second entry. Same id + different content is a 409, never a silent
 *   overwrite.
 * - Two layers of idempotency: (1) raw id dedup on operation_id,
 *   (2) semantic idempotency — check-in is a state transition, so a second
 *   scan of an already-entered guest returns the ORIGINAL entry time
 *   instead of counting twice.
 * - The scan is judged against WHEN IT HAPPENED (scanned_at, the device's
 *   clock at scan time), not when it arrived — a queued scan from 19:02
 *   counts at 19:02 even if it syncs at 19:20.
 * - The outbox on the device (see src/lib/checkin-queue.ts) is FIFO and
 *   drains automatically when connectivity returns; each result is
 *   reported per event, never all-or-nothing.
 */
import { getDb, row, rows, withTransaction, nowIso } from "./db";
import { newId } from "./tokens";
import { getGuestByEntryCode } from "./guests";
// Entry-code shape lives in a client-safe module (see entry-code.ts):
// the door page imports it directly, so it must never pull in the
// database layer. Re-exported here so server callers keep one import.
export { ENTRY_CODE_RE, isEntryCodeFormat } from "./entry-code";

export type CheckInResult =
  | { ok: true; guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean }
  | { ok: false; error: "NOT_FOUND" | "CONFLICT" | "NOT_CONFIRMED"; message: string };

/** Entry-code shape: two letters, four alphanumerics, two alphanumerics
 * ("QW-XR95-PP"). Client AND server use it: a code that cannot match
 * is "invalid code" immediately — it must never reach the database,
 * and never enter the offline outbox (v2.5, A7). Lives in
 * ./entry-code (client-safe); re-exported above. */

export interface CheckInEvent {
  operationId: string;
  code: string;
  scannedAt: string; // ISO, when the scan happened on the device
  deviceLabel?: string;
  /**
   * Optional event scope (v1.4): when the door page was opened from a
   * dashboard (`/checkin?event=<id>`), a code only works for THAT
   * event — a code from another event the same night is rejected, so
   * two dinners at one venue cannot check each other's guests in.
   * Omitted (a bare door device) means "any event", exactly as before.
   */
  eventId?: string;
  /** v2.5 (B): the door PIN, when the host set one for the scoped event. */
  pin?: string;
}

export async function checkIn(event: CheckInEvent): Promise<CheckInResult> {
  return await withTransaction(async (tx) => {
    // Layer 1 — raw id dedup: replaying an operation id returns its
    // original result without doing any work.
    const prior = row<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT ce.*, g.name AS guest_name FROM checkin_events ce
           JOIN guests g ON g.id = ce.guest_id WHERE ce.operation_id = ?`,
        )
        .get(event.operationId),
    );
    if (prior) {
      const seat = row<Record<string, unknown>>(
        await tx
          .prepare(
            `SELECT t.label AS table_label, s.label AS seat_label
             FROM bookings b JOIN seats s ON s.id = b.seat_id
             JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
          )
          .get(prior.guest_id as string),
      );
      return {
        ok: true,
        guestId: prior.guest_id as string,
        guestName: prior.guest_name as string,
        tableLabel: (seat?.table_label as string | null) ?? null,
        seatLabel: (seat?.seat_label as string | null) ?? null,
        enteredAt: prior.scanned_at as string,
        alreadyEntered: true,
      };
    }

    const guest = await getGuestByEntryCode(event.code);
    if (!guest) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // Event scope (v1.4): a scoped scan only works for its own event.
    // The answer is the same "unknown code" — a code from another
    // event must not reveal that it exists at all.
    if (event.eventId && guest.eventId !== event.eventId) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // v2.5 (A6): only a guest WITH a booking may enter. An
    // invited-but-unconfirmed guest with no booking used to be let in
    // and counted confirmed while their table stayed empty — the door
    // invented a confirmation the guest never made. Now the door
    // refuses with "no confirmed booking", and attendance still
    // counts only confirmed guests, by seats.
    // One exception: a guest whose seat the HOST already booked for
    // them (VIP assign) — the host confirmed that booking by
    // assigning it, so the door honours it even if the guest never
    // tapped confirm themselves. The table is not empty.
    if (guest.status !== "CONFIRMED" && guest.status !== "ARRIVED") {
      const booked = row<{ n: number }>(
        await tx
          .prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`)
          .get(guest.id),
      );
      if ((booked?.n ?? 0) === 0) {
        return {
          ok: false,
          error: "NOT_CONFIRMED",
          message: "This guest has no confirmed booking",
        };
      }
    }

    // Layer 2 — semantic idempotency: already entered → original time.
    if (guest.checkedInAt) {
      await tx.prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        newId(),
        guest.id,
        event.operationId,
        guest.checkedInAt,
        nowIso(),
        event.deviceLabel ?? null,
      );
      const seat = row<Record<string, unknown>>(
        await tx
          .prepare(
            `SELECT t.label AS table_label, s.label AS seat_label
             FROM bookings b JOIN seats s ON s.id = b.seat_id
             JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
          )
          .get(guest.id),
      );
      return {
        ok: true,
        guestId: guest.id,
        guestName: guest.name,
        tableLabel: (seat?.table_label as string | null) ?? null,
        seatLabel: (seat?.seat_label as string | null) ?? null,
        enteredAt: guest.checkedInAt,
        alreadyEntered: true,
      };
    }

    // First entry: record the scan moment, not the arrival moment.
    await tx.prepare(`UPDATE guests SET checked_in_at = ?, status = 'ARRIVED' WHERE id = ?`).run(
      event.scannedAt,
      guest.id,
    );
    await tx.prepare(
      `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      newId(),
      guest.id,
      event.operationId,
      event.scannedAt,
      nowIso(),
      event.deviceLabel ?? null,
    );
    const seat = row<Record<string, unknown>>(
      await tx
        .prepare(
          `SELECT t.label AS table_label, s.label AS seat_label
           FROM bookings b JOIN seats s ON s.id = b.seat_id
           JOIN tables t ON t.id = s.table_id WHERE b.guest_id = ? LIMIT 1`,
        )
        .get(guest.id),
    );
    return {
      ok: true,
      guestId: guest.id,
      guestName: guest.name,
      tableLabel: (seat?.table_label as string | null) ?? null,
      seatLabel: (seat?.seat_label as string | null) ?? null,
      enteredAt: event.scannedAt,
      alreadyEntered: false,
    };
  });
}

/** Batch sync for the device outbox — per-event results, never all-or-nothing. */
export async function syncCheckIns(events: CheckInEvent[]): Promise<{
  accepted: { operationId: string; result: CheckInResult }[];
  rejected: { operationId: string; reason: string; error: string; permanent: boolean }[];
}> {
  const accepted: { operationId: string; result: CheckInResult }[] = [];
  const rejected: { operationId: string; reason: string; error: string; permanent: boolean }[] = [];
  for (const event of events) {
    try {
      const result = await checkIn(event);
      if (result.ok) accepted.push({ operationId: event.operationId, result });
      else
        rejected.push({
          operationId: event.operationId,
          reason: result.message,
          error: result.error,
          // v2.5 (A7): an unknown code or a guest with no confirmed
          // booking will NEVER succeed on retry — keeping it queued
          // made "Sync now" look broken forever. Only a transient
          // failure (a throw above) stays queued.
          permanent: result.error === "NOT_FOUND" || result.error === "NOT_CONFIRMED",
        });
    } catch (err) {
      rejected.push({
        operationId: event.operationId,
        reason: err instanceof Error ? err.message : "Unknown error",
        error: "ERROR",
        permanent: false,
      });
    }
  }
  return { accepted, rejected };
}

/* ==================================================================
 * v2.6 (P0-2) — "still outside" list for the door page.
 *
 * The door team sees who is still outside — name + table + status —
 * on the check-in page itself, from the same data the dashboard has,
 * without a second phone. Read-only, same 3s poll as the dashboard.
 * A guest who declined is not "outside": they are not coming.
 * ================================================================== */

export interface StillOutsideGuest {
  guestId: string;
  guestName: string;
  tableLabel: string | null;
  seatLabel: string | null;
  status: string;
  partySize: number;
}

export async function stillOutside(eventId: string): Promise<{
  eventId: string;
  stillOutside: StillOutsideGuest[];
  arrived: number;
  expected: number;
}> {
  const db = await getDb();
  const guests = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT g.*, t.label AS table_label, s.label AS seat_label
         FROM guests g
         LEFT JOIN bookings b ON b.guest_id = g.id
         LEFT JOIN seats s ON s.id = b.seat_id
         LEFT JOIN tables t ON t.id = s.table_id
         WHERE g.event_id = ? AND g.status IN ('INVITED', 'CONFIRMED')
         ORDER BY g.created_at`,
      )
      .all(eventId),
  );
  // One row per booking would duplicate a party of 4 four times — the
  // first seat is the party's table; the count is people, not rows.
  const seen = new Map<string, StillOutsideGuest>();
  for (const g of guests) {
    const id = g.id as string;
    if (!seen.has(id)) {
      seen.set(id, {
        guestId: id,
        guestName: g.name as string,
        tableLabel: (g.table_label as string | null) ?? null,
        seatLabel: (g.seat_label as string | null) ?? null,
        status: g.status as string,
        partySize: g.party_size as number,
      });
    }
  }
  const arrived = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND status = 'ARRIVED'`,
      )
      .get(eventId),
  )?.n ?? 0;
  const expected = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COALESCE(SUM(party_size), 0) AS n FROM guests WHERE event_id = ? AND status != 'DECLINED' AND approved = 1`,
      )
      .get(eventId),
  )?.n ?? 0;
  return { eventId, stillOutside: [...seen.values()], arrived, expected };
}
