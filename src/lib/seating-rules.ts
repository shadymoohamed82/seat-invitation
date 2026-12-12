/**
 * Legacy shim (row 3, feature boundaries): the seating-rules engine
 * now lives in src/features/seating/. This file is ONLY re-exports
 * from that feature's public index — nothing else — so the old
 * import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule
 * R5).
 *
 * RETAINED at step (l) as permanent intra-feature wiring
 * (coordinator ruling, row 3): booking.ts imports mustSitWith
 * through this shim because R2 forbids a sibling value import and
 * importing the index would be an R6 cycle; seat-pick-requests
 * (guests feature, R3), templates (feature, R3) and
 * SeatingRulesPanel (shared, R5) also
 * cannot import the index. If the checker ever gains an
 * internal-module concept, this shim and keep-apart.ts are the
 * first candidates to move inside.
 */
export {
  addSeatingRule,
  evaluateSeatingRules,
  keptApartFrom,
  listSeatingRules,
  mustSitWith,
  removeSeatingRule,
} from "@/features/seating";
export type { RuleWarning, SeatingRule, SeatingRuleKind } from "@/features/seating";
