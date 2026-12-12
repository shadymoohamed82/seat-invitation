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
 * feature-resident and server-only, but lib callers (demo,
 * event-create, events — R5) and other features (ai, organizer,
 * templates, guests — R3) cannot import the seating index. Row 4
 * (guests) landed and this shim is still retained (D-4-3: the
 * guests feature cannot import the seating index either; its
 * invite-payload reads getVenue through here). Delete when the
 * remaining caller rows land or the checker gains an
 * internal-module concept.
 */
export {
  DEFAULT_VENUES,
  RETIRED_VENUE_IDS,
  SERVABLE_PHOTO_DATA_URL,
  cloneCustomVenue,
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
} from "@/features/seating";
