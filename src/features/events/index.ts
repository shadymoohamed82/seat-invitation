/**
 * Events feature — public API (row 5 (5B), feature boundaries).
 *
 * This index.ts is the ONLY import surface of the events feature.
 * Anything outside src/features/events/ must import events code
 * through this file, never through a deep path
 * (scripts/check-feature-boundaries.mjs enforces it, rule R2).
 *
 * SERVER BARREL — a client component must NEVER import this file:
 * it re-exports database code (events.ts), so a client import pulls
 * `pg` toward the client bundle and breaks the build with
 * "Can't resolve 'pg'" (the 1d lesson). Client code imports the
 * client-safe leaves by their shared paths directly
 * (shared/new-event-presets, shared/new-event-derived,
 * shared/table-preview, shared/numbers-deadline, shared/event-row);
 * app routes/pages, tests and scripts use this index.
 *
 * What lives in the feature (server-only): the hub that moved
 * verbatim in 5B (temporary >600-line exception, D-5-2) is fully
 * extracted and dissolved — live/fingerprints.ts (5C, E2),
 * listing.ts + stats.ts (5C, E5), settings.ts (5C, E6),
 * delete.ts (5E, E9), duplicate.ts + the demo split (demo.ts
 * seeder + demo-cleanup.ts scratch cleanup, 5E, D-5-10),
 * creation.ts (Group A, 5F LAST, E10) +
 * creation-orchestration.ts (5F, D-5-7) and event-read.ts
 * (Group B remainder, 5F). Hall reads + the seating engine left
 * for the seating feature in 5D (E7/E8) and the pure preview
 * builders for shared/venue-layout.ts — import those from
 * @/features/seating / shared, not here. createSchema /
 * CreateEventBody / isRetiredVenueId are shared vocabulary
 * (shared/event-create-schema.ts, D-5-7) — import them there,
 * not here.
 *
 * What deliberately does NOT live here, though it is events-owned:
 * - the unscoped listing — DELETED (ATLAS W2-04; D-FB4 had kept
 *   it shared-internal). It returned every event; the scoped
 *   listVisibleEvents below is the only listing that exists
 *   (P0-1).
 * - buildGuestCsv — guests feature (5A, plan E3).
 * - isNumbersFrozen — shared/numbers-deadline.ts (5A, plan E1);
 *   feature callers import the leaf directly (R3).
 * - The client UI (SettingsForm, new-event/*, settings/*,
 *   DuplicateForm, …) stays in src/components (D-5-1).
 * - mapEvent / publicEvent / PublicEvent / DEFAULT_MEAL_AR live in
 *   shared/event-row.ts (D-5-6) and are RE-EXPORTED here so
 *   app/test callers and the retained shim keep one surface.
 *
 * Retained shim (D-5-3, registered in LEGACY_SHIMS):
 * src/lib/events.ts — seating/guests/templates feature callers
 * (R3), this feature's own siblings (R2), and the client
 * DuplicateForm type import (R5) cannot
 * import this index. Permanent wiring, same ruling as the row-3/4
 * shims; E11 shim deletion does not happen.
 */
export { createEvent, createEventWithHostSecret } from "./creation";
export type { CreateEventInput } from "./creation";
export {
  AccountRequiredForCreationError,
  createEventInTransaction,
  executeEventCreation,
  finalizeEventCreation,
} from "./creation-orchestration";
export type { CreatedEventCore } from "./creation-orchestration";
export { getEvent, hashDoorPin, hashDoorPinSecure, doorPinMatches, verifyDoorPin, doorPinNeedsUpgrade, upgradeDoorPinIfLegacy } from "./event-read";
export { deleteEvent, getDeletedEvent, getDeletedEventByToken } from "./delete";
export type { DeletedEvent } from "./delete";
export { duplicateEvent } from "./duplicate";
export { assignGuestSection, assignGuestsSection, assignTableSection } from "./sections";
export type { DuplicateEventInput } from "./duplicate";
export { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent } from "./demo";
export type { DemoSeeder } from "./demo";
export {
  LIVE_VERIFICATION_CUTOFF,
  SCRATCH_CLEANUP_IDS,
  SCRATCH_CLEANUP_RULES,
  SCRATCH_VENUE_NAMES,
  cleanupLiveVerificationEvents,
  cleanupLiveVerificationVenues,
} from "./demo-cleanup";
export { eventVersion, eventVersionIfExists, eventVersionWithRequests, inviteVersionByToken, requestsVersion } from "./live/fingerprints";
export { listVisibleEvents } from "./listing";
export { eventStats, isMissingSampleColumnError, mealBookingCounts } from "./stats";
export type { EventStats } from "./stats";
export {
  updateEventSettings,
  hasDoorCheckins,
  DOOR_MODE_LOCKED_MESSAGE,
  recordGeneralLinkOpen,
  confirmedGuests,
  setNumbersDeadline,
} from "./settings";
export {
  DEFAULT_MEAL_AR,
  mapEvent,
  publicEvent,
} from "@/lib/shared/event-row";
export type { PublicEvent } from "@/lib/shared/event-row";
