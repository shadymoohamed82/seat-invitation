/**
 * Seat-pick batch primitives — shared by bulk decide
 * (seat-pick-bulk.ts) and the deadline sweep
 * (seat-pick-requests.ts), split out when the sweep adopted the
 * same batching (lane A residuals, 2026-12-25) so neither file
 * carries the other's copy and seat-pick-requests stays under
 * the file ceiling. Server-only (imports the database).
 */
import { getDb, rows, nowIso } from "@/lib/db";
import { listKeepApart } from "@/lib/keep-apart";

/** The hard-flag reason flagHoldRequests uses — shared so a clash
 * created inside a batch (below) declines with the same words the
 * sequential re-flag produced. */
export const KEEP_APART_HARD_REASON =
  "Must sit apart from a guest already at this table.";

export interface ApprovalClashTracker {
  /** True when an approval earlier in this batch seated a
   * keep-apart counterpart at this request's table. */
  clashes(req: { guestId: string; seatId: string }): boolean;
  /** Record a successful approval's occupant for later requests. */
  noteApproved(req: { guestId: string; seatId: string }): void;
}

/**
 * Sequential-semantics guard for batched flag judging (decideBulk
 * and the deadline sweep share it): soft flags judge BOOKED seats
 * only, so approvals (HELD, never booked) cannot change them —
 * but a hard flag CAN appear mid-batch when an earlier approval
 * puts a live-held keep-apart counterpart at a later request's
 * table. The old per-request re-flag saw that; this reproduces it
 * from two bounded reads (keep-apart pairs, the pending seats'
 * tables, both tenant-scoped) by noting each approval's table.
 * Without it the batch snapshot would approve into holdSeat's
 * guard and the request would end denied — a different outcome
 * from the sequential loop's leave-pending / decline-with-reason.
 */
export async function loadApprovalClashTracker(
  eventId: string,
  pending: { guestId: string; seatId: string }[],
): Promise<ApprovalClashTracker> {
  const pairs = await listKeepApart(eventId);
  const apartFrom = new Map<string, Set<string>>();
  for (const pair of pairs) {
    for (const [a, b] of [[pair.guestAId, pair.guestBId], [pair.guestBId, pair.guestAId]]) {
      const set = apartFrom.get(a) ?? new Set<string>();
      set.add(b);
      apartFrom.set(a, set);
    }
  }
  const seatIds = [...new Set(pending.map((r) => r.seatId))];
  const seatRows = rows<{ id: string; table_id: string }>(
    await (await getDb())
      .prepare(
        `SELECT id, table_id FROM seats
         WHERE event_id = ? AND id IN (${seatIds.map(() => "?").join(",")})`,
      )
      .all(eventId, ...seatIds),
  );
  const tableOfSeat = new Map(seatRows.map((r) => [r.id, r.table_id]));
  const approvedAtTable = new Map<string, Set<string>>();
  return {
    clashes(req) {
      const tableId = tableOfSeat.get(req.seatId);
      if (!tableId) return false; // missing seat: flags already hard
      const occupants = approvedAtTable.get(tableId);
      if (!occupants) return false;
      for (const other of apartFrom.get(req.guestId) ?? []) {
        if (occupants.has(other)) return true;
      }
      return false;
    },
    noteApproved(req) {
      const tableId = tableOfSeat.get(req.seatId);
      if (!tableId) return;
      const occupants = approvedAtTable.get(tableId) ?? new Set<string>();
      occupants.add(req.guestId);
      approvedAtTable.set(tableId, occupants);
    },
  };
}

/** Rows per batched decline UPDATE — bounds statement size
 * (3 params/row) and lock window; pending is already capped at
 * HOLD_REQUEST_LIST_LIMIT, so this is at most 10 statements. */
const DECLINE_BATCH_CHUNK = 100;

/**
 * Decline many pending requests with one reason, in chunked
 * UPDATEs (deadline sweep decline disposition + bulk decline-all;
 * was decideHoldRequest's SELECT + UPDATE + joined re-read per
 * request — 3N queries to write the same three columns).
 *
 * decided_at semantics, preserved deliberately: each row's
 * timestamp is generated per row, in pending (oldest-first)
 * order, exactly as the sequential loop generated it before each
 * decide — so timestamps stay non-decreasing in pending order,
 * the only property consumers observe (latest-decided sort,
 * MAX(decided_at) fingerprint, display). A single shared
 * timestamp would tie rows the sequential loop ordered. The
 * values land earlier than the sequential loop's (generated at
 * batch start, not after 3N round trips) — wall-clock values no
 * consumer can pin either way.
 *
 * Tenant + state scope in the statement itself: only this
 * event's still-pending rows move, so a request the host decided
 * after the caller's list snapshot is never rewritten (the
 * sequential loop threw on it — decline-all aborted mid-bulk;
 * the batch skips it and declines the rest). Returns rows this
 * call actually declined. Reason cleaning matches
 * decideHoldRequest (trim, 200 chars, blank = null).
 */
export async function declinePendingRequests(
  eventId: string,
  pending: { id: string }[],
  reason?: string | null,
): Promise<number> {
  const cleanReason = reason?.trim() ? reason.trim().slice(0, 200) : null;
  const db = await getDb();
  let declined = 0;
  for (let start = 0; start < pending.length; start += DECLINE_BATCH_CHUNK) {
    const chunk = pending.slice(start, start + DECLINE_BATCH_CHUNK);
    const decidedAt = chunk.map(() => nowIso());
    const cases = chunk.map(() => "WHEN ? THEN ?").join(" ");
    const ids = chunk.map((r) => r.id);
    const result = await db
      .prepare(
        `UPDATE seat_hold_requests
         SET status = 'denied',
             decided_at = CASE id ${cases} END,
             decision_reason = ?
         WHERE event_id = ? AND status = 'pending'
           AND id IN (${ids.map(() => "?").join(",")})`,
      )
      .run(
        ...chunk.flatMap((r, i) => [r.id, decidedAt[i]]),
        cleanReason,
        eventId,
        ...ids,
      );
    declined += result.changes;
  }
  return declined;
}
