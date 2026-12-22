/**
 * Refund/revoke/cancel money policy — shared leaf (slice 3
 * policy, moved here in slice 4 so the operator module executes
 * the SAME function without a sibling-feature value import; the
 * billable-guests / guest-cap precedent).
 *
 * Terms approved by Shady 2026-12-22, stated on /pricing and
 * /help from the dictionary (trustRefund*):
 * - full refund before publish;
 * - full refund within 14 days of paying, if the invitation has
 *   not been sent to guests yet;
 * - after sending: free postponement keeping the same link and
 *   entitlement, or the amount held as credit for 12 months if
 *   the occasion is cancelled;
 * - full refund if the platform itself materially fails.
 * The access lock stays off and no payment is taken yet.
 *
 * Pure function over VERIFIED facts. The platform does not track
 * whether the host sent the link (sending is the host's own act,
 * never automatic) and holds no payment date, so sent/payment
 * facts arrive only when the operator has verified them with the
 * host — unknown facts answer operator_decision, never an
 * automatic refund. The operator surface executes the outcome
 * by hand with step-up, a typed reason and audit; a live night
 * NEVER breaks over money (guest protection).
 */

/** Full-refund window after paying, while unsent (approved). */
export const REFUND_UNSENT_WINDOW_DAYS = 14;
/** Credit held after a sent invitation is cancelled (approved). */
export const REFUND_CREDIT_MONTHS = 12;

export type RefundPhase = "available" | "published" | "consumed" | "cancelled";

export interface RefundPolicyInput {
  /** available = pass not yet attached (refund before publish). */
  phase: RefundPhase;
  confirmedGuests: number;
  checkedIn: boolean;
  /** Any guest ever saw a live invitation (opened/confirmed). */
  invitationsOpened: boolean;
  /** Operator-verified: host already sent the invitation to
   *  guests. Null/undefined = not verified — never guessed. */
  sentToGuests?: boolean | null;
  /** Operator-verified days since the host paid. Null/undefined
   *  = not verified — the platform holds no payment date. */
  daysSincePayment?: number | null;
  /** Operator-verified material failure of the platform itself. */
  materialPlatformFailure?: boolean;
}

export interface RefundPolicy {
  passOutcome: "refunded" | "return_available" | "operator_decision" | "spent";
  /** What the money does under the approved terms. */
  moneyOutcome:
    | "full_refund"
    | "postponement_or_credit"
    | "operator_decision"
    | "spent";
  /** Months of credit when moneyOutcome is postponement_or_credit. */
  creditMonths: number | null;
  /** What guests/door experience, whatever the money does. */
  guestAccess: "not_open" | "calm_closed" | "protected";
  hostEditing: "open" | "frozen";
  reason: string;
}

export function refundPolicy(input: RefundPolicyInput): RefundPolicy {
  const guestsHoldInvitations = input.invitationsOpened || input.confirmedGuests > 0;
  if (input.materialPlatformFailure) {
    return {
      passOutcome: "refunded", moneyOutcome: "full_refund", creditMonths: null,
      guestAccess: input.phase === "available"
        ? "not_open"
        : input.phase === "cancelled" ? "calm_closed" : "protected",
      hostEditing: input.phase === "available" ? "open" : "frozen",
      reason: "Material platform failure: full refund; guests stay protected.",
    };
  }
  if (input.phase === "available") {
    return {
      passOutcome: "refunded", moneyOutcome: "full_refund", creditMonths: null,
      guestAccess: "not_open", hostEditing: "open",
      reason: "Refund before publish is full and clean; the draft stays a draft.",
    };
  }
  if (input.phase === "consumed" || input.checkedIn) {
    return {
      passOutcome: "spent", moneyOutcome: "spent", creditMonths: null,
      guestAccess: "protected", hostEditing: "frozen",
      reason: "The night happened; the pass is spent and guests stay protected.",
    };
  }
  // Published or cancelled, night not consumed.
  const guestAccess = input.phase === "cancelled" ? "calm_closed" : "protected";
  if (guestsHoldInvitations || input.sentToGuests === true) {
    return {
      passOutcome: "operator_decision",
      moneyOutcome: "postponement_or_credit",
      creditMonths: REFUND_CREDIT_MONTHS,
      guestAccess, hostEditing: "frozen",
      reason:
        "Invitation already sent: free postponement on the same link and " +
        "entitlement, or 12-month credit on cancellation — operator executes by hand.",
    };
  }
  if (
    input.sentToGuests === false &&
    input.daysSincePayment != null &&
    input.daysSincePayment <= REFUND_UNSENT_WINDOW_DAYS
  ) {
    return {
      passOutcome: "refunded", moneyOutcome: "full_refund", creditMonths: null,
      guestAccess: "calm_closed", hostEditing: "frozen",
      reason: "Unsent within 14 days of paying: full refund, close calmly.",
    };
  }
  // Unsent window passed, or sent/payment facts unverified: the
  // approved terms promise no automatic cash here. The operator
  // verifies with the host and decides — typed reason + audit.
  return {
    passOutcome: "operator_decision", moneyOutcome: "operator_decision",
    creditMonths: null, guestAccess, hostEditing: "frozen",
    reason:
      "Sent/payment facts unverified or the 14-day unsent window passed: " +
      "operator verifies with the host and decides; nothing auto-refunds.",
  };
}
