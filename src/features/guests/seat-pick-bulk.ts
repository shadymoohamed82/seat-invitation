/**
 * Bulk decide for seat-pick requests (§c.2) — split from
 * seat-pick-requests.ts (lane A, 2026-12-25) when the flag batching
 * below landed; that file was at the 600-line ceiling.
 *
 * Lane A fix: the old loop called flagHoldRequest per pending
 * request, and each call reloads the shared context (hall tables +
 * seats, seating rules twice, keep-apart pairs, guest names — ~6
 * queries with no rules, more with them), so approving 40 requests
 * paid ~40 context loads. Flags now come from ONE flagHoldRequests
 * batch, the same batch the approvals queue GET already used.
 *
 * Semantics are the sequential loop's, preserved deliberately:
 * - Soft flags cannot change during a bulk: they judge BOOKED
 *   seats only (evaluateSeatingRules / tableOfGuest), and an
 *   approval creates a HELD seat, never a booking.
 * - Hard flags CAN change during a bulk, in exactly one way: an
 *   approval earlier in the loop puts a live-held occupant at a
 *   table, and a later requester who must sit apart from that
 *   guest becomes hard-blocked. The old loop saw that because it
 *   re-flagged after each approval. bulkClashTracker below
 *   reproduces it from two bounded reads (keep-apart pairs, the
 *   pending seats' tables) by noting each approval's table —
 *   so approve-clean still leaves that request pending and
 *   approve-all still declines it with the same reason, instead
 *   of the batch snapshot approving it into holdSeat's guard
 *   (which would mark it denied: a different outcome).
 * - Changes from OUTSIDE the bulk mid-loop (another actor seating
 *   someone, a hold expiring) are judged from the batch snapshot
 *   rather than re-read per request. The safety invariant does
 *   not move: holdSeat re-checks keep-apart/accessible/section
 *   eligibility at approval time, so a hard violation can never
 *   be approved — in that race the request is denied with the
 *   reason, the same outcome the old flag-then-decide race had.
 */
import { getDb, rows } from "@/lib/db";
import { listKeepApart } from "@/lib/keep-apart";
import {
  decideHoldRequest,
  flagHoldRequests,
  listHoldRequests,
  type HoldRequest,
  type RequestFlags,
} from "./seat-pick-requests";

/** The hard-flag reason flagHoldRequests uses — kept identical so
 * approve-all declines a bulk-created clash with the same words
 * the sequential loop produced. */
const KEEP_APART_REASON = "Must sit apart from a guest already at this table.";

interface BulkClashTracker {
  /** True when an approval earlier in this bulk seated a
   * keep-apart counterpart at this request's table. */
  clashes(req: HoldRequest): boolean;
  /** Record a successful approval's occupant for later requests. */
  noteApproved(req: HoldRequest): void;
}

async function loadBulkClashTracker(
  eventId: string,
  pending: HoldRequest[],
): Promise<BulkClashTracker> {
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

/**
 * Bulk decide (§c.2). Oldest first — first requested, first reviewed.
 * - "approve-clean": approves every pending request that breaks no
 *   hard and no soft rule; the rest stay pending.
 * - "approve-all": approves every pending request that is not
 *   hard-blocked (soft-breaking ones included — the host saw the
 *   count + warning first); hard-blocked ones are declined with a
 *   reason naming the block.
 * - "decline-all": declines every pending request with the given
 *   reason (or none).
 * A failed approval (seat taken meanwhile) marks that request denied
 * with the reason and the bulk continues — one taken seat never
 * blocks the other 40 requests. Returns the counts the host sees.
 */
export async function decideBulk(
  eventId: string,
  bulk: "approve-clean" | "approve-all" | "decline-all",
  reason?: string | null,
): Promise<{ approved: number; declined: number; blocked: number; leftPending: number }> {
  const pending = await listHoldRequests(eventId, "pending");
  let approved = 0;
  let declined = 0;
  let blocked = 0;
  // One flag batch + clash tracker for the whole queue (decline-all
  // judges nothing, so it loads neither).
  const flags: RequestFlags[] = bulk === "decline-all" || pending.length === 0
    ? []
    : await flagHoldRequests(eventId, pending);
  const clash = bulk === "decline-all" || pending.length === 0
    ? null
    : await loadBulkClashTracker(eventId, pending);
  for (let i = 0; i < pending.length; i++) {
    const req = pending[i];
    if (bulk === "decline-all") {
      await decideHoldRequest(eventId, req.id, false, reason);
      declined++;
      continue;
    }
    const flag = flags[i];
    const hard = flag.hard || (clash?.clashes(req) ?? false);
    if (hard) {
      // Hard-blocked is never approvable — in approve-all it is
      // declined with the reason; in approve-clean it stays pending
      // for the host to look at (the queue still shows it, blocked).
      if (bulk === "approve-all") {
        const why = flag.hard ? flag.reasons[0] : KEEP_APART_REASON;
        await decideHoldRequest(eventId, req.id, false, why ?? "Blocked by a seating rule.");
        declined++;
        blocked++;
      } else {
        blocked++;
      }
      continue;
    }
    if (bulk === "approve-clean" && flag.soft) continue;
    try {
      await decideHoldRequest(eventId, req.id, true);
      approved++;
      clash?.noteApproved(req);
    } catch {
      // decideHoldRequest already marked it denied with the reason
      // (seat taken meanwhile) — count it and keep going.
      declined++;
    }
  }
  return { approved, declined, blocked, leftPending: (await listHoldRequests(eventId, "pending")).length };
}
