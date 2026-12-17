/**
 * Seating feature — public API (row 3, feature boundaries).
 *
 * This index.ts is the ONLY import surface of the seating feature.
 * Anything outside src/features/seating/ must import seating code
 * through this file, never through a deep path
 * (scripts/check-feature-boundaries.mjs enforces it, rule R2).
 *
 * What lives here in this slice (row 3, Builder 1):
 * - keep-apart.ts + seating-rules.ts (the rules engine; merged
 *   into one module — R2 forbids sibling imports).
 * - vision.ts (the "draw from photo" engine; its provider contract
 *   lives in shared, src/lib/shared/vision-provider.ts — B1).
 * - demo-layout.ts (DEMO_LAYOUT, the legacy layouts, LAYOUTS,
 *   isLegacyLayout) — the DATA lives in src/lib/shared/demo-layout.ts
 *   and is re-exported here (see the shared file's header: a client
 *   module needs the layouts by value, so they cannot sit behind
 *   this server barrel — 1d lesson).
 *
 * What deliberately does NOT live here, though it is seating-owned:
 * - The client-safe leaves (webgl.ts, retired-venues.ts,
 *   place-cards.ts) live in src/lib/shared/ and are RE-EXPORTED
 *   here (templates precedent): client components import them by
 *   value, and a leaf a client component needs lives in shared,
 *   never behind a server barrel (1d lesson — the barrel also
 *   carries db code, which breaks the client build with
 *   "Can't resolve 'pg'"). Server callers use this index; client
 *   callers import the shared path directly.
 *
 * What deliberately does NOT live here yet (Builders 2/3): venues.ts,
 * custom-venue.ts, booking.ts, SeatMap, Hall3D, CustomVenueEditor,
 * layout.ts (pixel helpers move with SeatMap). Their old src/lib/
 * paths keep working until they move.
 * (Builder 2, (e): venue-parsing — the venue-description parser,
 * split by clause type; the implementation lives in shared
 * (D-3B2-1: client components need it by value, so it cannot sit
 * behind the server barrel) and is re-exported here; normaliseDigits
 * promoted to shared. (f): layout-generation — the hall-layout
 * generator, split (generateLayout, validateHallSpec) with the four
 * hall-type presets table-driven and the compact tiers one list;
 * same shared home (D-3B2-2). (f) also: venue-registry — the venue
 * catalogue (venues.ts, DB-backed, server-only) lives in the feature
 * as venue-registry.ts; its old path is a shim. (g): booking — the
 * booking engine lives in the feature as booking.ts, suggestSeating
 * split into named steps; the tx-callback functions stay whole.)
 *
 * Row 3 final state (Builder 3, (h)-(l)): layout.ts split into
 * shared hall-geometry / seat-pixels / layout-check (re-exported
 * below; type re-exports died — types live in @/lib/types);
 * SeatMap/Hall3D/CustomVenueEditor stay in src/components (client
 * components, D-3B1-2/3) split by concern under seat-map/ and
 * hall3d/. At step (l) the webgl, place-cards, vision,
 * retired-venues, demo-layout, custom-venue and parse-venue shims
 * were deleted. Four shims remain as recorded exceptions:
 * keep-apart + seating-rules (coordinator ruling — permanent
 * intra-feature wiring for booking.ts; R2/R6) and venues + booking
 * (lib/feature callers cannot import this index — R5/R3; same
 * mechanism). See scripts/check-feature-boundaries.mjs LEGACY_SHIMS.
 *
 * Row 5 slice 5D (events E7/E8): hall reads (hall-reads.ts) and
 * the seating engine (seating-engine.ts) join from the events hub.
 * App routes/tests import them from this index; feature/sibling
 * callers route through the @/lib/venues shim re-export (D-5-8,
 * no new shim). The pure preview builders are shared
 * (shared/venue-layout.ts), never behind this server barrel.
 */
export { hasWebGL } from "@/lib/shared/webgl";
export { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
export { buildPlaceCards } from "@/lib/shared/place-cards";
export type { PlaceCard, PlaceCardGuest } from "@/lib/shared/place-cards";
export {
  addKeepApart,
  keptApartFrom,
  listKeepApart,
  removeKeepApart,
  tableViolatesKeepApart,
} from "./seating-rules";
export type { KeepApartRule } from "./seating-rules";
export {
  addSeatingRule,
  evaluateSeatingRules,
  listSeatingRules,
  mustSitWith,
  removeSeatingRule,
} from "./seating-rules";
export type { RuleWarning, SeatingRule, SeatingRuleKind } from "./seating-rules";
export {
  clampVisionLongTables,
  clampVisionSeats,
  describeDroppedTable,
  suggestLayoutFromPhoto,
  visionClampWarning,
  visionCountClampWarning,
  visionToSpec,
  withVisionTimeout,
} from "./vision";
export type { VisionSuggestion } from "./vision";
export {
  DEMO_LAYOUT,
  LAYOUTS,
  LEGACY_CINEMA_LAYOUT,
  LEGACY_DEMO_LAYOUT,
  isLegacyLayout,
} from "@/lib/shared/demo-layout";
export {
  DEFAULT_HALL_SPEC,
  MAX_VENUE_DESCRIPTION_CHARS,
  assumedFields,
  capacityNoteFor,
  hallSpecSeatTotal,
  parseVenueDescription,
} from "@/lib/shared/venue-parsing";
export type {
  EntrancePosition,
  HallSpec,
  HallSpecField,
  ParsedVenueDescription,
  StagePosition,
  TableGroup,
} from "@/lib/shared/venue-parsing";
export {
  AUCTION_FEATURE,
  AUCTION_FEATURE_LEFT,
  COMPACT_TIERS,
  CUSTOM_LAYOUT_WIDTHS,
  FIRST_ROW_Y,
  HALL_TYPE_DEFAULTS,
  HALL_TYPE_GENERATORS,
  LONG_GRID_X,
  MAX_CUSTOM_SEATS,
  MAX_LONG_TABLES,
  MAX_OVAL_TABLES,
  MAX_ROUND_TABLES,
  MAX_SQUARE_TABLES,
  OFFERED_HALL_TYPES,
  SCREEN_FEATURE,
  compactScaleFor,
  compactScaleForRows,
  entranceFeatureFor,
  featuresForLayout,
  firstRowY,
  generateBanquetLayout,
  generateCabaretLayout,
  generateGalaLayout,
  generateGardenLayout,
  generateHallTypeLayout,
  generateLayout,
  generateRowsLayout,
  gridTableScale,
  hallTypeLayout,
  layoutTablesToPreview,
  longGridFits,
  longGridRowYs,
  longStackFits,
  longTablePlacement,
  nextFreeSlot,
  roundHalfHeightPct,
  roundRowGapPct,
  roundRowPitchPct,
  roundTableScale,
  rowYs,
  specFeatures,
  stageFeatureFor,
  tableOverlapsDanceFloor,
  tablesToSpec,
  validateCustomLayout,
  validateHallSpec,
} from "@/lib/shared/layout-generation";
export type { GeneratedLayout, HallType, HallTypeLayout } from "@/lib/shared/layout-generation";
export {
  DEFAULT_VENUES,
  builtinVenueLayout,
  SERVABLE_PHOTO_DATA_URL,
  cloneCustomVenue,
  cloneVenueRow,
  createCustomVenue,
  ensureVenues,
  __resetVenueSeedForTests,
  getStoredVenuePhoto,
  getVenue,
  listBuiltInVenues,
  listVenues,
  photoVersionHash,
  setVenuePhoto,
  updateCustomVenueLayout,
  venuePhotoUrl,
} from "./venue-registry";
export {
  HOLD_MINUTES,
  assignSeatToGuest,
  changeSeatAndMeal,
  confirmBooking,
  declineInvitation,
  holdSeat,
  assertSeatEligible,
  releaseHold,
  suggestSeating,
  sweepExpiredHolds,
  swapGuestSeats,
  unassignSeat,
} from "./booking";
export {
  DANCE_FLOOR,
  DANCE_FLOOR_FEATURE,
  ENTRANCE,
  ENTRANCE_FEATURE,
  HALL_ASPECT,
  LEGACY_ROW_LABELS,
  LEGACY_ROW_SEATS,
  LEGACY_ROW_Y,
  LONG_TABLE_H_PCT,
  LONG_TABLE_OVERHANG,
  LONG_TABLE_SHORT_H_PCT,
  LONG_TABLE_W_PCT,
  OVAL_TABLE_H_PCT,
  OVAL_TABLE_W_PCT,
  ROUND_HALL_FEATURES,
  ROUND_TABLE_H_PCT,
  ROUND_TABLE_W_PCT,
  ROW_AISLE_X0_PCT,
  ROW_AISLE_X1_PCT,
  ROW_BOX_H_PCT,
  ROW_SAG_PCT,
  ROW_SEAT_LIMITS,
  ROW_X0_PCT,
  ROW_X1_PCT,
  SEAT_ORBIT,
  SQUARE_SEAT_OVERHANG_PCT,
  SQUARE_TABLE_H_PCT,
  SQUARE_TABLE_W_PCT,
  STAGE,
  STAGE_FEATURE,
  TABLE_SEAT_LIMITS,
  layoutFeatures,
  rowSeatMapPos,
  squareSeatPos,
} from "@/lib/shared/hall-geometry";
export {
  capSeatHitPx,
  featureLabelFits,
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  ovalSeatSpacingPx,
  roundSeatSpacingPx,
  rowSeatDotPx,
  rowSeatHitPx,
  rowSeatSpacingPx,
  seatDotPx,
  seatDotRenderPx,
  seatHitPx,
  squareSeatSpacingPx,
} from "@/lib/shared/seat-pixels";
export {
  checkLayout,
  longTableHeightPct,
  longTableRenderSize,
  minTableGap,
  normalizeLayoutGeometry,
  tableFootprint,
} from "@/lib/shared/layout-check";
export {
  listTables,
  listTablesWithSeats,
  listSeats,
  mapSeatView,
} from "./hall-reads";
export {
  SEATING_HAS_BOOKINGS_MESSAGE,
  SEATING_NEEDS_HALL_MESSAGE,
  insertLayoutTables,
  rebuildHallTables,
  repointBookings,
  snapshotBookings,
  isVenueLayoutLocked,
  updateVenueLayout,
  changeEventVenue,
  setEventSeating,
} from "./seating-engine";
export { previewVenueLayout, restoreVenueLayout } from "./layout-edit";
export type { BookedSeatFact, LayoutConsequences } from "./layout-edit";
export { analyzeSeating } from "@/lib/shared/seating-intelligence";
export type {
  SeatingAnalysis, SeatingBucket, SeatingConflict, SeatingSnapshot,
  SeatingSuggestion,
} from "@/lib/shared/seating-intelligence";
export type { SeatEligibility } from "./booking";
