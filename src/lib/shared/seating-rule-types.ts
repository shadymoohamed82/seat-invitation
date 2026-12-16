/**
 * Seating-rule type surface — shared (check7 slice B, shim drain).
 *
 * SeatingRuleKind / SeatingRule / RuleWarning lived in the seating
 * feature, so the shared SeatingRulesPanel had to import the kind
 * type through the legacy shim at src/lib/seating-rules.ts (shared
 * may not import a feature, R5). These are plain data shapes with no
 * feature dependency, so they move here verbatim — one definition,
 * no copy. The feature imports and re-exports them, so the seating
 * index and the shim surface are unchanged.
 */

export type SeatingRuleKind = "must_together" | "prefer_near" | "must_apart" | "vip_near_stage";

export interface SeatingRule {
  id: string;
  eventId: string;
  kind: SeatingRuleKind;
  guestAId: string;
  guestAName: string;
  guestBId: string | null;
  guestBName: string | null;
  note: string | null;
}

export interface RuleWarning {
  ruleId: string;
  kind: SeatingRuleKind;
  guestAName: string;
  guestBName: string | null;
  /** What is wrong, in plain words the dashboard can show. */
  message: string;
  /** Hard rules block seating; soft rules warn only. */
  severity: "hard" | "soft";
}
