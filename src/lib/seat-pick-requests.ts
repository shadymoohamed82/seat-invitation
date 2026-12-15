/**
 * Legacy shim (row 4 (4B), feature boundaries): approval-mode
 * seat-pick requests now live in
 * src/features/guests/seat-pick-requests.ts (renamed by concept
 * from hold-requests.ts, D-4-6). This file is ONLY re-exports from
 * that feature's public index — nothing else
 * (scripts/check-feature-boundaries.mjs enforces the shape, R5).
 * The surface below is exactly the old src/lib/hold-requests.ts
 * surface; the SeatPick* type aliases live on the index only.
 *
 * RETAINED as a recorded exception (D-4-3, row-3 permanent-wiring
 * mechanism): its remaining caller is the guests feature's own
 * sibling invite-payload.ts — R2 forbids a sibling value import
 * and importing the index would be an R6 cycle. App routes and
 * tests re-pointed to @/features/guests in 4B. Delete if the
 * checker gains an internal-module concept.
 */
export {
  createHoldRequest,
  decideBulk,
  decideHoldRequest,
  flagHoldRequest,
  flagHoldRequests,
  getHoldRequest,
  listHoldRequests,
  listHoldRequestsForGuest,
  sweepDeadlineRequests,
} from "@/features/guests";
export type { HoldRequest, RequestFlags } from "@/features/guests";
