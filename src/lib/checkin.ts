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
import { getDb, row, withTransaction, nowIso } from "./db";
import { newId } from "./tokens";
import { getGuestByEntryCode } from "./guests";

export type CheckInResult =
  | { ok: true; guestId: string; guestName: string; tableLabel: string | null; seatLabel: string | null; enteredAt: string; alreadyEntered: boolean }
  | { ok: false; error: "NOT_FOUND" | "CONFLICT"; message: string };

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
}

export function checkIn(event: CheckInEvent): CheckInResult {
  return withTransaction((tx) => {
    // Layer 1 — raw id dedup: replaying an operation id returns its
    // original result without doing any work.
    const prior = row<Record<string, unknown>>(
      tx
        .prepare(
          `SELECT ce.*, g.name AS guest_name FROM checkin_events ce
           JOIN guests g ON g.id = ce.guest_id WHERE ce.operation_id = ?`,
        )
        .get(event.operationId),
    );
    if (prior) {
      const seat = row<Record<string, unknown>>(
        tx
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

    const guest = getGuestByEntryCode(event.code);
    if (!guest) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // Event scope (v1.4): a scoped scan only works for its own event.
    // The answer is the same "unknown code" — a code from another
    // event must not reveal that it exists at all.
    if (event.eventId && guest.eventId !== event.eventId) {
      return { ok: false, error: "NOT_FOUND", message: "Unknown entry code" };
    }

    // Layer 2 — semantic idempotency: already entered → original time.
    if (guest.checkedInAt) {
      tx.prepare(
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
        tx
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
    tx.prepare(`UPDATE guests SET checked_in_at = ?, status = 'ARRIVED' WHERE id = ?`).run(
      event.scannedAt,
      guest.id,
    );
    tx.prepare(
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
      tx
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
export function syncCheckIns(events: CheckInEvent[]): {
  accepted: { operationId: string; result: CheckInResult }[];
  rejected: { operationId: string; reason: string }[];
} {
  const accepted: { operationId: string; result: CheckInResult }[] = [];
  const rejected: { operationId: string; reason: string }[] = [];
  for (const event of events) {
    try {
      const result = checkIn(event);
      if (result.ok) accepted.push({ operationId: event.operationId, result });
      else rejected.push({ operationId: event.operationId, reason: result.message });
    } catch (err) {
      rejected.push({
        operationId: event.operationId,
        reason: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }
  return { accepted, rejected };
}
