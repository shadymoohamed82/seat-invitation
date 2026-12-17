/**
 * Booking engine barrel (check5 god-file split of the former
 * 1461-line booking.ts). Public API identical — every name callers
 * imported from "./booking" (via the seating feature index) is
 * re-exported here, so no caller edits. Implementation lives in
 * cohesive siblings, bodies verbatim:
 * - booking-core.ts    guest-row lock, gates, hold timing, sweep
 * - booking-hold.ts    holdSeat, releaseHold
 * - booking-confirm.ts confirmBooking, declineInvitation
 * - booking-assign.ts  assignSeatToGuest, unassignSeat, swapGuestSeats
 * - booking-suggest.ts suggestSeating (read-only)
 * - booking-change.ts  changeSeatAndMeal
 * The concurrency rationale (conditional UPDATE, UNIQUE seat_id,
 * same-guest serialisation) is documented at the top of
 * booking-core.ts.
 */
export { HOLD_MINUTES, assertSeatEligible, sweepExpiredHolds } from "./booking-core";
export type { SeatEligibility } from "./booking-core";
export { holdSeat, releaseHold } from "./booking-hold";
export { confirmBooking, declineInvitation } from "./booking-confirm";
export {
  assignSeatToGuest,
  swapGuestSeats,
  unassignSeat,
} from "./booking-assign";
export { suggestSeating } from "./booking-suggest";
export { changeSeatAndMeal } from "./booking-change";
