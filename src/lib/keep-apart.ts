/**
 * Legacy shim (row 3, feature boundaries): the keep-apart engine
 * now lives in src/features/seating/. This file is ONLY re-exports
 * from that feature's public index — nothing else — so the old
 * import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule
 * R5).
 *
 * RETAINED at step (l) as permanent intra-feature wiring
 * (coordinator ruling, row 3): booking.ts imports the rules engine
 * through this shim because R2 forbids a sibling value import and
 * importing the index would be an R6 cycle; seat-pick-requests
 * (guests feature, R3) and templates (feature, R3) also cannot
 * import the index. If the
 * checker ever gains an internal-module concept, this shim and
 * seating-rules.ts are the first candidates to move inside.
 */
export {
  addKeepApart,
  keptApartFrom,
  listKeepApart,
  removeKeepApart,
  tableViolatesKeepApart,
} from "@/features/seating";
export type { KeepApartRule } from "@/features/seating";
