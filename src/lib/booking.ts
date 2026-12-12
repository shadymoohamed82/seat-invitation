/**
 * Legacy shim (row 3, feature boundaries): the booking engine now
 * lives in src/features/seating/booking.ts. This file is ONLY
 * re-exports from that feature's public index — nothing else — so
 * the old import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule R5).
 *
 * RETAINED at step (l) as a recorded exception (same mechanism as
 * the ruled keep-apart/seating-rules shims): the booking engine is
 * feature-resident and server-only, but lib callers (hold-requests,
 * invite-payload — R5) cannot import the seating index. Delete when
 * the guests row (4) lands or the checker gains an internal-module
 * concept. BookingError is NOT re-exported here — it lives in
 * shared error vocabulary (@/lib/error-codes).
 */
export {
  HOLD_MINUTES,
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
