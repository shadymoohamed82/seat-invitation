/**
 * Legacy shim (row 4 (4B), feature boundaries): the guest hub now
 * lives in src/features/guests/guests.ts. This file is ONLY
 * re-exports from that feature's public index — nothing else — so
 * the old import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, R5).
 * The surface below is exactly the old src/lib/guests.ts surface.
 *
 * RETAINED as a recorded exception (D-4-3, same mechanism as the
 * row-3 keep-apart/seating-rules/venues/booking shims): its
 * remaining callers cannot import the guests index — the seating
 * feature (booking.ts, seating-rules.ts — R3), shared lib
 * (checkin.ts until row 6 — R5; the events feature's duplicate.ts
 * since row 5 slice 5E — R3), and the
 * guests feature's own siblings (seat-pick-requests.ts,
 * invite-payload.ts — R2 forbids a sibling value import and
 * importing the index would be an R6 cycle). App routes/pages,
 * tests and scripts re-pointed to @/features/guests in 4B. Delete
 * when those caller rows land or the checker gains an
 * internal-module concept.
 */
export {
  approveGuest,
  findGuestForResend,
  getDeletedGuestByToken,
  getGuestByEntryCode,
  getGuestById,
  getGuestByToken,
  listGuests,
  listLinkResends,
  mapGuest,
  markReminderSent,
  recordLinkResend,
  regenerateToken,
  registerGeneralGuest,
  removeGuest,
  restoreGuest,
  saveGuests,
  setGuestPhone,
  updateGuestAnswers,
} from "@/features/guests";
export type {
  GuestRowInput,
  LinkResendRecord,
  ResendRequest,
} from "@/features/guests";
