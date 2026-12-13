/**
 * Halls feature — public API (Wave 3 Slice 3, My halls).
 * The ONLY import surface; app routes/pages/tests import here,
 * never a deep path (check-feature-boundaries R2). Client-safe
 * shapes live in src/lib/shared/hall-asset.ts and are re-exported
 * for server callers; client components import the shared leaf.
 */
export {
  addHallSetup,
  addSetupVersion,
  createHall,
  getHall,
  getHallPhoto,
  hallConflicts,
  hallPhotoHash,
  listHalls,
  pinEventToHall,
  resolvePinnedSetup,
  saveHallFromEvent,
  updateHall,
} from "./halls";
export type {
  CreateHallInput,
  HallDefaults,
  HallLayoutInput,
  HallSetupSummary,
  HallSummary,
  PinnedHallSetup,
} from "./halls";
