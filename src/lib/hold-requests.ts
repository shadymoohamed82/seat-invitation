/**
 * Control dial — seat picks in approval mode (v2.7).
 *
 * Competitor lesson (Vowana): self-pick needs a host control dial —
 * instant vs approval. The dial is `events.pick_mode` ("instant" is
 * the default and the behaviour every existing event already has;
 * "approval" means a guest's tap does NOT take the seat — it creates
 * a request the host approves or denies from the approval queue).
 *
 * Rules:
 * - A request names one guest + one seat. The seat must be free (or
 *   held-expired) at request time, and pass keep-apart + the
 *   accessible hold-back, exactly like a hold — a request for a seat
 *   the guest could never hold is refused at once, not queued.
 * - Approving performs the real hold (server-timed, HOLD_MINUTES)
 *   — if the seat was taken meanwhile, approval fails with
 *   SEAT_UNAVAILABLE and the request is marked denied with that
 *   reason, so the host never approves a seat that is gone.
 * - Denying (or a failed approval) ends the request; the guest keeps
 *   nothing. The guest's invitation polls the request status via the
 *   invite version endpoint (frontend agent wires the UI).
 * - Requests are per event and host-visible; they never auto-expire
 *   (the host decides), but an approved-then-expired hold behaves
 *   exactly like any other expired hold.
 */
import { getDb, row, rows, nowIso } from "./db";
import { newId } from "./tokens";
import { getGuestById } from "./guests";
import { getEvent } from "./events";
import { BookingError, holdSeat } from "./booking";
import { tableViolatesKeepApart } from "./keep-apart";

export interface HoldRequest {
  id: string;
  eventId: string;
  guestId: string;
  guestName: string;
  seatId: string;
  seatLabel: string;
  tableLabel: string;
  status: "pending" | "approved" | "denied";
  createdAt: string;
  decidedAt: string | null;
}

function mapRequest(r: Record<string, unknown>, guestName: string, seatLabel: string, tableLabel: string): HoldRequest {
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    guestId: r.guest_id as string,
    guestName,
    seatId: r.seat_id as string,
    seatLabel,
    tableLabel,
    status: r.status as HoldRequest["status"],
    createdAt: r.created_at as string,
    decidedAt: (r.decided_at as string | null) ?? null,
  };
}

export function createHoldRequest(guestId: string, seatId: string): HoldRequest {
  const guest = getGuestById(guestId);
  if (!guest) throw new BookingError("GUEST_NOT_FOUND", "Guest not found");
  if (guest.status === "DECLINED") {
    throw new BookingError("GUEST_DECLINED", "This guest declined the invitation");
  }
  if (guest.source === "general" && !guest.approved) {
    throw new BookingError("NOT_APPROVED", "The host hasn't approved this invitation yet");
  }
  const event = getEvent(guest.eventId);
  if (!event) throw new BookingError("EVENT_NOT_FOUND", "Event not found");
  if (event.pickMode !== "approval") {
    throw new BookingError("SEAT_UNAVAILABLE", "This event takes seat picks instantly — no approval is needed.");
  }
  const db = getDb();
  const seat = row<{ id: string; label: string; status: string; table_id: string; hold_expires_at: string | null }>(
    db.prepare(`SELECT id, label, status, table_id, hold_expires_at FROM seats WHERE id = ? AND event_id = ?`).get(seatId, guest.eventId),
  );
  if (!seat) throw new BookingError("SEAT_UNAVAILABLE", "Seat not found");
  const now = nowIso();
  const free = seat.status === "FREE" || (seat.status === "HELD" && !!seat.hold_expires_at && seat.hold_expires_at <= now);
  if (!free) {
    throw new BookingError(
      seat.status === "HELD" ? "SEAT_HELD" : "SEAT_UNAVAILABLE",
      seat.status === "HELD"
        ? "That seat is held by another guest right now — it frees up if they don't confirm"
        : "That seat was just taken — please pick another",
    );
  }
  if (tableViolatesKeepApart(guest.eventId, seat.table_id, guestId)) {
    throw new BookingError("KEEP_APART", "That table holds a guest you must not sit with — please pick another table, or ask the host");
  }
  const table = row<{ label: string }>(db.prepare(`SELECT label FROM tables WHERE id = ?`).get(seat.table_id));
  const existing = row<{ id: string }>(
    db.prepare(`SELECT id FROM seat_hold_requests WHERE event_id = ? AND guest_id = ? AND seat_id = ? AND status = 'pending'`).get(guest.eventId, guestId, seatId),
  );
  if (existing) {
    throw new BookingError("SEAT_HELD", "You already asked the host about this seat — it is still waiting for approval.");
  }
  const id = newId();
  db.prepare(
    `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)`,
  ).run(id, guest.eventId, guestId, seatId, now);
  return mapRequest(
    { id, event_id: guest.eventId, guest_id: guestId, seat_id: seatId, status: "pending", created_at: now, decided_at: null },
    guest.name,
    seat.label,
    table?.label ?? "",
  );
}

export function listHoldRequests(eventId: string, status?: "pending" | "approved" | "denied"): HoldRequest[] {
  const found = rows<Record<string, unknown>>(
    getDb()
      .prepare(
        status
          ? `SELECT * FROM seat_hold_requests WHERE event_id = ? AND status = ? ORDER BY created_at`
          : `SELECT * FROM seat_hold_requests WHERE event_id = ? ORDER BY created_at`,
      )
      .all(...(status ? [eventId, status] : [eventId])),
  );
  return found.map((r) => {
    const guest = getGuestById(r.guest_id as string);
    const seat = row<{ label: string; table_id: string }>(
      getDb().prepare(`SELECT label, table_id FROM seats WHERE id = ?`).get(r.seat_id as string),
    );
    const table = seat
      ? row<{ label: string }>(getDb().prepare(`SELECT label FROM tables WHERE id = ?`).get(seat.table_id))
      : undefined;
    return mapRequest(r, guest?.name ?? "Removed guest", seat?.label ?? "", table?.label ?? "");
  });
}

export function getHoldRequest(eventId: string, requestId: string): HoldRequest | undefined {
  return listHoldRequests(eventId).find((r) => r.id === requestId);
}

/**
 * Approve (performs the real hold) or deny a pending request.
 * Returns the decided request. An approval that finds the seat taken
 * marks the request denied with the reason instead of throwing —
 * the host sees why, and the guest's wait ends either way.
 */
export function decideHoldRequest(
  eventId: string,
  requestId: string,
  approve: boolean,
): { request: HoldRequest; holdExpiresAt?: string } {
  const db = getDb();
  const found = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM seat_hold_requests WHERE id = ? AND event_id = ?`).get(requestId, eventId),
  );
  if (!found) throw new BookingError("SEAT_UNAVAILABLE", "Seat-pick request not found.");
  if (found.status !== "pending") throw new BookingError("SEAT_UNAVAILABLE", "That request was already decided.");
  const decidedAt = nowIso();
  if (!approve) {
    db.prepare(`UPDATE seat_hold_requests SET status = 'denied', decided_at = ? WHERE id = ?`).run(decidedAt, requestId);
    const req = getHoldRequest(eventId, requestId)!;
    return { request: req };
  }
  try {
    const held = holdSeat(found.guest_id as string, found.seat_id as string);
    db.prepare(`UPDATE seat_hold_requests SET status = 'approved', decided_at = ? WHERE id = ?`).run(decidedAt, requestId);
    const req = getHoldRequest(eventId, requestId)!;
    return { request: req, holdExpiresAt: held.holdExpiresAt };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Seat unavailable";
    db.prepare(`UPDATE seat_hold_requests SET status = 'denied', decided_at = ? WHERE id = ?`).run(decidedAt, requestId);
    // The denial carries the reason in the thrown error — the route
    // answers 409 SEAT_UNAVAILABLE with it, so the host learns the
    // seat was taken meanwhile instead of seeing a silent denial.
    throw new BookingError("SEAT_UNAVAILABLE", reason);
  }
}
