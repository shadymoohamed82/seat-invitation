/**
 * Legacy shim (row 3, feature boundaries): the venue registry now
 * lives in src/features/seating/venue-registry.ts (renamed by job
 * from venues.ts). This file is ONLY re-exports from that feature's
 * public index — nothing else — so the old import path keeps working
 * while callers move (scripts/check-feature-boundaries.mjs enforces
 * the shape, rule R5).
 *
 * RETAINED at step (l) as a recorded exception (same mechanism as
 * the ruled keep-apart/seating-rules shims): the registry is
 * feature-resident and server-only, but the events feature's own
 * modules (since row 5 — R3/R2; lib/event-create.ts was deleted in
 * slice 5F when its orchestration moved into the events feature)
 * and other features (ai, organizer,
 * templates, guests — R3) cannot import the seating index. Row 4
 * (guests) landed and this shim is still retained (D-4-3: the
 * guests feature cannot import the seating index either; its
 * invite-payload reads getVenue through here). Delete when the
 * remaining caller rows land or the checker gains an
 * internal-module concept.
 *
 * Row 5 slice 5D (D-5-8): the hall reads (listTables /
 * listTablesWithSeats / listSeats, now seating-feature modules)
 * also re-export through here for feature/sibling callers that
 * cannot import the seating index — guests invite-payload +
 * seat-pick-requests, templates, seating-rules and the seating
 * engine itself (R3/R2). App routes/tests use @/features/seating.
 * Row 5 slice 5F: insertLayoutTables also re-exports here so
 * event creation (events feature) reuses the one layout -> rows
 * writer without importing the seating index (R3).
 * Wave 4 W4-03: the rebuild seam (snapshot/rebuild/repoint) also
 * re-exports here so layout-edit (preview/undo, same feature)
 * composes it without a deep sibling import (R2).
 */
export {
  DEFAULT_VENUES,
  RETIRED_VENUE_IDS,
  SERVABLE_PHOTO_DATA_URL,
  cloneCustomVenue,
  cloneVenueRow,
  createCustomVenue,
  ensureVenues,
  getStoredVenuePhoto,
  getVenue,
  listBuiltInVenues,
  listVenues,
  photoVersionHash,
  setVenuePhoto,
  updateCustomVenueLayout,
  venuePhotoUrl,
  listTables,
  listTablesWithSeats,
  listSeats,
  insertLayoutTables,
  rebuildHallTables,
  repointBookings,
  snapshotBookings,
} from "@/features/seating";
