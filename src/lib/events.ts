/**
 * Legacy shim (row 5 (5B), feature boundaries): the events code
 * now lives in src/features/events/ (hub dissolved in 5F). This
 * file is ONLY
 * re-exports from that feature's public index — nothing else — so
 * the old import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, R5).
 * The surface below is the old src/lib/events.ts surface minus the
 * 5A/5B extractions (isNumbersFrozen -> shared/numbers-deadline,
 * buildGuestCsv -> guests feature, the unscoped listing ->
 * shared/event-listing per D-FB4, deleted outright by ATLAS
 * W2-04) and the 5D seating move (hall
 * reads + seating engine -> @/features/seating, feature/sibling
 * callers via the @/lib/venues shim per D-5-8; preview builders
 * -> shared/venue-layout.ts; dead getSeat /
 * VENUE_LAYOUT_LOCKED_MESSAGE deleted, D-FB5) — none of those is
 * on the events index, so none can be re-exported here.
 *
 * RETAINED as permanent wiring (D-5-3, row-3/row-4 mechanism): its
 * remaining callers cannot import the events index — the seating,
 * guests and templates features (R3), the events feature's own
 * siblings (R2: settings, duplicate, demo, demo-cleanup,
 * creation-orchestration), the client DuplicateForm type
 * import (R5). Tests/scripts re-pointed in 5H (E11 as amended by
 * D-5-3) — the one remaining test import is the shim-equivalence
 * pin itself. App routes/pages re-pointed to @/features/events in 5B (demo /
 * duplicate importers in 5E, when lib/demo.ts + lib/duplicate.ts
 * were deleted). The surface mirrors the index exactly
 * (feature-boundaries shim-equivalence test). Delete only if the
 * checker ever gains an internal-module concept and every feature
 * caller re-points.
 */
export {
  createEvent,
  createEventWithHostSecret,
  getEvent,
  hashDoorPin,
  doorPinMatches,
  listVisibleEvents,
  eventVersion,
  eventVersionWithRequests,
  requestsVersion,
  eventStats,
  updateEventSettings,
  hasDoorCheckins,
  DOOR_MODE_LOCKED_MESSAGE,
  mealBookingCounts,
  deleteEvent,
  getDeletedEvent,
  getDeletedEventByToken,
  recordGeneralLinkOpen,
  confirmedGuests,
  setNumbersDeadline,
  DEFAULT_MEAL_AR,
  mapEvent,
  publicEvent,
  duplicateEvent,
  DEMO_EVENT_ID,
  ensureDemoSeeded,
  resetDemoEvent,
  LIVE_VERIFICATION_CUTOFF,
  SCRATCH_CLEANUP_IDS,
  SCRATCH_CLEANUP_RULES,
  SCRATCH_VENUE_NAMES,
  cleanupLiveVerificationEvents,
  cleanupLiveVerificationVenues,
  createEventInTransaction,
  executeEventCreation,
  finalizeEventCreation,
} from "@/features/events";
export type {
  CreateEventInput,
  EventStats,
  DeletedEvent,
  PublicEvent,
  DuplicateEventInput,
  DemoSeeder,
  CreatedEventCore,
} from "@/features/events";
