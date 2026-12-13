/**
 * Refund/revoke/cancel money policy — shared leaf (slice 3
 * policy, moved here in slice 4 so the operator module executes
 * the SAME function without a sibling-feature value import; the
 * billable-guests / guest-cap precedent). Design: slice-a-lock.md
 * §2.3/§2.4, locked 2026-12-12: refund full before publish; a
 * live night NEVER breaks over money. Pure function — the
 * operator surface executes the outcome with step-up + audit;
 * this policy is the contract it must not improvise around.
 */

export type RefundPhase = "available" | "published" | "consumed" | "cancelled";

export interface RefundPolicyInput {
  /** available = pass not yet attached (refund before publish). */
  phase: RefundPhase;
  confirmedGuests: number;
  checkedIn: boolean;
  /** Any guest ever saw a live invitation (opened/confirmed). */
  invitationsOpened: boolean;
}

export interface RefundPolicy {
  passOutcome: "refunded" | "return_available" | "operator_decision" | "spent";
  /** What guests/door experience, whatever the money does. */
  guestAccess: "not_open" | "calm_closed" | "protected";
  hostEditing: "open" | "frozen";
  reason: string;
}

/**
 * Refund/revoke/cancel money policy (slice A §2.3/§2.4, locked
 * 2026-12-12: refund full before publish; a live night NEVER
 * breaks over money). Pure function — slice 4's operator surface
 * executes the outcome with password/passkey step-up + audit;
 * this policy is the contract it must not improvise around.
 */
export function refundPolicy(input: RefundPolicyInput): RefundPolicy {
  if (input.phase === "available") {
    return {
      passOutcome: "refunded", guestAccess: "not_open", hostEditing: "open",
      reason: "Refund before publish is full and clean; the draft stays a draft.",
    };
  }
  if (input.phase === "consumed" || input.checkedIn) {
    return {
      passOutcome: "spent", guestAccess: "protected", hostEditing: "frozen",
      reason: "The night happened; the pass is spent and guests stay protected.",
    };
  }
  const guestsHoldInvitations = input.invitationsOpened || input.confirmedGuests > 0;
  if (input.phase === "cancelled") {
    return guestsHoldInvitations
      ? {
          passOutcome: "operator_decision", guestAccess: "calm_closed", hostEditing: "frozen",
          reason: "Host cancellation after invitations opened never auto-refunds; the operator decides.",
        }
      : {
          passOutcome: "return_available", guestAccess: "calm_closed", hostEditing: "frozen",
          reason: "Cancelled before invitations ever opened: the pass may return to available.",
        };
  }
  // published, not consumed, not cancelled: refund/revoke request.
  return guestsHoldInvitations
    ? {
        passOutcome: "operator_decision", guestAccess: "protected", hostEditing: "frozen",
        reason: "Guests hold live invitations: links and door stay open through date+48h; money is case-by-case.",
      }
    : {
        passOutcome: "refunded", guestAccess: "calm_closed", hostEditing: "frozen",
        reason: "Published but never opened and nobody confirmed: refund and close calmly.",
      };
}
