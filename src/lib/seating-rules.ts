/**
 * Legacy shim (row 3, feature boundaries): the seating-rules engine
 * now lives in src/features/seating/. This file is ONLY re-exports
 * from that feature's public index — nothing else — so the old
 * import path keeps working while callers move
 * (scripts/check-feature-boundaries.mjs enforces the shape, rule
 * R5).
 *
 * Check6: the seating sibling moved inside (booking-suggest
 * imports ./seating-rules directly, internal-module concept).
 * Check7: rule types moved to shared/seating-rule-types.ts,
 * draining the SeatingRulesPanel type import. RETAINED only for
 * seat-pick-requests (guests, R3) and templates (R3) VALUE
 * callers, which cannot import the seating index.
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
