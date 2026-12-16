/**
 * Legacy shim (row 3, feature boundaries): the keep-apart engine
 * now lives in src/features/seating/. This file is ONLY re-exports
 * from that feature's public index — nothing else — so the old
 * import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule
 * R5).
 *
 * Check6: the seating siblings moved inside (booking-* import
 * ./seating-rules directly, internal-module concept). RETAINED
 * only for seat-pick-requests (guests feature, R3) and templates
 * (feature, R3), which cannot import the seating index.
 */
export {
  addKeepApart,
  keptApartFrom,
  listKeepApart,
  removeKeepApart,
  tableViolatesKeepApart,
} from "@/features/seating";
export type { KeepApartRule } from "@/features/seating";
