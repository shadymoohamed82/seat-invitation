/**
 * Legacy shim (row 4 (4B), feature boundaries): the guest hub now
 * lives in src/features/guests/guests.ts. This file is ONLY
 * re-exports from that feature's public index — nothing else — so
 * the old import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, R5).
 * The surface below is exactly the old src/lib/guests.ts surface.
 *
 * Check6: the guests siblings moved inside (./guests direct
 * imports, internal-module concept). RETAINED only for callers
 * that cannot import the guests index: seating (booking-*,
 * seating-rules — R3), checkin (R3) and events duplicate (R3).
 * App routes/pages, tests and scripts re-pointed to
 * @/features/guests in 4B.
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
