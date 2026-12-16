/**
 * Layout generation — from a HallSpec to a twin map (v2.3).
 *
 * The generator is deterministic (the same spec always draws the same
 * hall) and lives with the geometry: it reuses the constants and the
 * `checkLayout` gate from ../layout.ts, and it REFUSES to return a
 * failing layout instead of drawing a broken map. A failure surfaces
 * as a clear error the form shows — never a broken map in the DB.
 *
 * Moved here from src/lib/custom-venue.ts (row 3 (f), feature
 * boundaries) and renamed by job: this module generates hall
 * layouts. The old path stays as a legacy re-export shim.
 *
 * HOME — why shared, not the seating feature (D-3B2-2, same class
 * as D-3B2-1 for venue-parsing): pure geometry, needed by value
 * from client components (CustomVenueEditor, SeatMap, Hall3D,
 * SettingsForm, TemplatePreview, StepReview, useNewEventForm) —
 * behind the server barrel it would pull `pg` into the client
 * bundle (build-3e.log). The seating public index re-exports it;
 * the API surface is the seating feature's, the home is shared.
 *
 * Placement (round halls only — the only shape v2.3 generates):
 * - Columns by count: ≤8 → 2 (x 24/76), 9–12 → 3 (x 20/50/80),
 *   13–16 → 4 (x 12.5/37.5/62.5/87.5), 17–30 → 5, drawn at compact
 *   scale (0.8 for 17–25, 0.7 for 26–30) so five columns fit.
 * - Rows fill front to back (nearest the stage first). The row pitch
 *   is COMPUTED from the round-table footprint at the narrowest
 *   rendered width (256px) + a 1% gap, so rows never touch on any
 *   phone. The first row starts just clear of the stage (y≈18 full
 *   size, ≈16 compact) — starting at the top is what leaves room for
 *   a sixth compact row and for a horizontal long table at the bottom.
 *   At most 6 compact rows fit, so a hall holds at most 30 round tables.
 * - Long tables: vertical on the far sides beside ≤8 round tables
 *   (stacked two per side when there are 3–4, their height following
 *   their seat count); ONE horizontal long table along the bottom
 *   beside 9–16 round tables; none beside 17+ round tables — the
 *   rule, with its reasons, lives in longTablePlacement().
 * - VIP: the first vipTables round tables in reading order (front
 *   row, left to right). Labels T-01… in reading order, then long
 *   tables continue the numbering — the same scheme as DEMO_LAYOUT.
 * - Dance floor: shown only when no table sits on it (2-column
 *   halls). With 3–5 columns the middle column covers the dance
 *   floor, so there is none — the review screen says so in one line
 *   instead of drawing one under a table, and offers the fix that
 *   restores it (8 round tables or fewer). SeatMap hides it on the
 *   same rule, so the drawn map and the gate can never disagree.
 *
 * Split (god-file extraction, behaviour identical): the implementation
 * lives in cohesive sibling modules — layout-generation-geometry
 * (caps/tiers/grid/long placement), -features (stage/entrance/screen/
 * auction boxes), -validation (validateHallSpec/validateCustomLayout),
 * -build (the generateLayout pipeline), -preview (preview/spec
 * round-trip, nextFreeSlot), -hall-types (gala/cabaret/garden/banquet).
 * This file is the barrel: the public API is exactly what it was, and
 * every existing import path keeps working unchanged.
 */

export {
  COMPACT_TIERS,
  CUSTOM_LAYOUT_WIDTHS,
  FIRST_ROW_Y,
  LONG_GRID_X,
  MAX_CUSTOM_SEATS,
  MAX_LONG_TABLES,
  MAX_OVAL_TABLES,
  MAX_ROUND_TABLES,
  MAX_SQUARE_TABLES,
  compactScaleFor,
  compactScaleForRows,
  firstRowY,
  gridTableScale,
  longGridFits,
  longGridRowYs,
  longStackFits,
  longTablePlacement,
  roundHalfHeightPct,
  roundRowGapPct,
  roundRowPitchPct,
  roundTableScale,
  rowYs,
  tableOverlapsDanceFloor,
} from "./layout-generation-geometry";
export type {
  GeneratedLayout,
} from "./layout-generation-geometry";
export {
  AUCTION_FEATURE,
  AUCTION_FEATURE_LEFT,
  SCREEN_FEATURE,
  entranceFeatureFor,
  featuresForLayout,
  specFeatures,
  stageFeatureFor,
} from "./layout-generation-features";
export {
  validateCustomLayout,
  validateHallSpec,
} from "./layout-generation-validation";
export {
  generateLayout,
} from "./layout-generation-build";
export {
  layoutTablesToPreview,
  nextFreeSlot,
  tablesToSpec,
} from "./layout-generation-preview";
export {
  HALL_TYPE_DEFAULTS,
  HALL_TYPE_GENERATORS,
  OFFERED_HALL_TYPES,
  generateBanquetLayout,
  generateCabaretLayout,
  generateGalaLayout,
  generateGardenLayout,
  generateHallTypeLayout,
  generateRowsLayout,
  hallTypeLayout,
} from "./layout-generation-hall-types";
export type {
  HallType,
  HallTypeLayout,
} from "./layout-generation-hall-types";
