/**
 * Legacy shim (row 3, feature boundaries): the booking engine now
 * lives in src/features/seating/booking.ts. This file is ONLY
 * re-exports from that feature's public index — nothing else — so
 * the old import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule R5).
 *
 * RETAINED at step (l) as a recorded exception (same mechanism as
 * the ruled keep-apart/seating-rules shims): the booking engine is
 * feature-resident and server-only, and its guests-feature callers
 * (seat-pick-requests, invite-payload — R3) cannot import the
 * seating index. Row 4 (guests) landed and this shim is still
 * retained (D-4-3 — the earlier "delete when the guests row lands"
 * note was wrong). Delete when a checker internal-module concept
 * exists. BookingError is NOT re-exported here — it lives in
 * shared error vocabulary (@/lib/error-codes).
 */
export {
  HOLD_MINUTES,
  assertSeatEligible,
  assignSeatToGuest,
  changeSeatAndMeal,
  confirmBooking,
  declineInvitation,
  holdSeat,
  releaseHold,
  suggestSeating,
  sweepExpiredHolds,
  swapGuestSeats,
  unassignSeat,
} from "@/features/seating";
