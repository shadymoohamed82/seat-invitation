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
 *   re-flagged after each approval. loadApprovalClashTracker
 *   (seat-pick-batch.ts, shared with the deadline sweep)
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
 * - "decline-all" judges nothing, so it skips flags entirely and
 *   settles through declinePendingRequests: chunked UPDATEs with
 *   per-row decided_at generated in pending order (the sequential
 *   loop's ordering property), instead of decideHoldRequest's
 *   3 queries per request. A row the host decided after the list
 *   snapshot is skipped, not rewritten — the sequential loop
 *   threw on it and aborted the bulk mid-way.
 */
import {
  decideHoldRequest,
  flagHoldRequests,
  listHoldRequests,
  type RequestFlags,
} from "./seat-pick-requests";
import {
  declinePendingRequests,
  KEEP_APART_HARD_REASON,
  loadApprovalClashTracker,
} from "./seat-pick-batch";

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
  if (bulk === "decline-all") {
    const declined = await declinePendingRequests(eventId, pending, reason);
    return {
      approved: 0,
      declined,
      blocked: 0,
      leftPending: (await listHoldRequests(eventId, "pending")).length,
    };
  }
  let approved = 0;
  let declined = 0;
  let blocked = 0;
  // One flag batch + clash tracker for the whole queue.
  const flags: RequestFlags[] = pending.length === 0
    ? []
    : await flagHoldRequests(eventId, pending);
  const clash = pending.length === 0
    ? null
    : await loadApprovalClashTracker(eventId, pending);
  for (let i = 0; i < pending.length; i++) {
    const req = pending[i];
    const flag = flags[i];
    const hard = flag.hard || (clash?.clashes(req) ?? false);
    if (hard) {
      // Hard-blocked is never approvable — in approve-all it is
      // declined with the reason; in approve-clean it stays pending
      // for the host to look at (the queue still shows it, blocked).
      if (bulk === "approve-all") {
        const why = flag.hard ? flag.reasons[0] : KEEP_APART_HARD_REASON;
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
