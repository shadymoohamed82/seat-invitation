/**
 * Shared error UI (v2.8 Wave 2 — ticket + error UI).
 *
 * ONE helper every screen uses to turn an API error into copy:
 * `noticeForCode(dict, code, status)` → { title, reason, action } —
 * WHAT happened / WHY / WHAT NEXT, in the current language, from the
 * dictionary. Never a bare error, never "Something went wrong" where
 * the product knows why, never a stack trace.
 *
 * Contract (stable — InviteFlow.tsx and Dashboard.tsx adopt it):
 * - `code` is a registry code from src/lib/error-codes.ts (or the
 *   `error` field of a check-in response, which carries the code).
 *   An unknown / missing code falls back to the HTTP status, then to
 *   the generic reason — never empty.
 * - Every branch returns a non-empty title AND a non-empty action
 *   (the next step the person can actually take).
 * - Guest-facing refusals never name another guest: KEEP_APART says
 *   "another guest", never who. No refusal ever says "rule".
 */
import type { Dict } from "./i18n";

export interface ErrorNoticePayload {
  title: string;
  reason?: string;
  action?: string;
}

export function noticeForCode(
  dict: Dict,
  code: string | undefined,
  status: number,
): ErrorNoticePayload {
  // The status is the backstop: a rate limit, a host gate, a missing
  // page or a deleted event must read correctly even when the body
  // carries no code (or a code this client does not know yet).
  if (status === 429)
    return {
      title: dict.rateLimitedTitle,
      reason: dict.rateLimitedWhy,
      action: dict.rateLimitedNext,
    };
  switch (code) {
    case "VALIDATION_FAILED":
    case "INVALID_JSON":
      return {
        title: dict.errValidationTitle,
        reason: dict.errValidationWhy,
        action: dict.errValidationNext,
      };
    case "INVALID_TOKEN":
      return {
        title: dict.invalidLinkTitle,
        reason: dict.invalidLinkWhy,
        action: dict.invalidLinkNext,
      };
    case "NOT_FOUND":
    case "EVENT_NOT_FOUND":
      return {
        title: dict.notFoundTitle,
        reason: dict.notFoundWhy,
        action: dict.notFoundBack,
      };
    case "GUEST_NOT_FOUND":
      return {
        title: dict.notFoundTitle,
        reason: dict.errGuestNotFoundWhy,
        action: dict.invalidLinkNext,
      };
    case "FORBIDDEN":
      return {
        title: dict.errForbiddenTitle,
        reason: dict.errForbiddenWhy,
        action: dict.errForbiddenNext,
      };
    case "VISION_HOST_REQUIRED":
      return {
        title: dict.errVisionHostTitle,
        reason: dict.errVisionHostWhy,
        action: dict.errVisionHostNext,
      };
    case "VENUE_PHOTO_HOST_REQUIRED":
      return {
        title: dict.errVenuePhotoHostTitle,
        reason: dict.errVenuePhotoHostWhy,
        action: dict.errVenuePhotoHostNext,
      };
    case "NO_DESIGN_HEAD":
      return {
        title: dict.errNoDesignHeadTitle,
        reason: dict.errNoDesignHeadWhy,
        action: dict.errNoDesignHeadNext,
      };
    case "STORAGE_QUOTA_EXCEEDED":
      return {
        title: dict.errStorageQuotaTitle,
        reason: dict.errStorageQuotaWhy,
        action: dict.errStorageQuotaNext,
      };
    case "VENUE_PHOTO_SHARED":
      return {
        title: dict.errVenuePhotoSharedTitle,
        reason: dict.errVenuePhotoSharedWhy,
        action: dict.errVenuePhotoSharedNext,
      };
    case "UNAUTHORIZED":
      return {
        title: dict.errUnauthorizedTitle,
        reason: dict.errUnauthorizedWhy,
        action: dict.errUnauthorizedNext,
      };
    case "RATE_LIMITED":
      return {
        title: dict.rateLimitedTitle,
        reason: dict.rateLimitedWhy,
        action: dict.rateLimitedNext,
      };
    case "INTERNAL_ERROR":
      return {
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
      };
    case "SEAT_UNAVAILABLE":
      return {
        title: dict.seatTakenTitle,
        reason: dict.seatTakenWhy,
        action: dict.seatTakenNext,
      };
    case "SEAT_HELD":
      return {
        title: dict.seatHeldTitle,
        reason: dict.seatHeldWhy,
        action: dict.seatHeldNext,
      };
    case "NO_VALID_HOLD":
      return {
        title: dict.holdExpiredTitle,
        reason: dict.holdExpiredWhy,
        action: dict.holdExpiredNext,
      };
    case "PARTY_LIMIT":
      return {
        title: dict.partyLimitTitle,
        reason: dict.partyLimitWhy,
        action: dict.partyLimitNext,
      };
    case "PARTY_SHORTFALL":
      return {
        title: dict.errShortfallTitle,
        reason: dict.errShortfallWhy,
        action: dict.partyShortfallNext,
      };
    case "GUEST_DECLINED":
      return {
        title: dict.declinedTitle,
        reason: dict.declinedBody,
        action: dict.errDeclinedNext,
      };
    case "NOT_APPROVED":
      return {
        title: dict.waitingApprovalTitle,
        reason: dict.waitingApprovalWhy,
        action: dict.waitingApprovalNext,
      };
    case "NOT_YOUR_SEAT":
      return {
        title: dict.errNotYourSeatTitle,
        reason: dict.errNotYourSeatWhy,
        action: dict.errNotYourSeatNext,
      };
    case "FROZEN":
      return {
        title: dict.errFrozenTitle,
        reason: dict.frozenMeal,
        action: dict.errFrozenNext,
      };
    case "KEEP_APART":
      // Never names the other guest, never says "rule" — the host's
      // seating rules are the host's business, not the guest's.
      return {
        title: dict.errKeepApartTitle,
        reason: dict.errKeepApartWhy,
        action: dict.errKeepApartNext,
      };
    case "ACCESSIBLE_HELD":
      return {
        title: dict.errAccessibleHeldTitle,
        reason: dict.errAccessibleHeldWhy,
        action: dict.errAccessibleHeldNext,
      };
    case "HOLD_PENDING":
      return {
        title: dict.errHoldPendingTitle,
        reason: dict.errHoldPendingWhy,
        action: dict.errHoldPendingNext,
      };
    case "WRONG_PIN":
      return {
        title: dict.errWrongPinTitle,
        reason: dict.errWrongPinWhy,
        action: dict.errWrongPinNext,
      };
    case "NOT_CONFIRMED":
      return {
        title: dict.notConfirmedTitle,
        reason: dict.notConfirmedWhy,
        action: dict.notConfirmedNext,
      };
    case "EVENT_FINISHED":
      return {
        title: dict.doorFinishedTitle,
        reason: dict.doorFinishedWhy,
        action: dict.doorAskHost,
      };
    case "UNKNOWN_ENTRY_CODE":
      return {
        title: dict.unknownCodeTitle,
        reason: dict.unknownCodeWhy,
        action: dict.unknownCodeNext,
      };
    case "LINK_CLOSED":
      return {
        title: dict.errLinkClosedTitle,
        reason: dict.errLinkClosedWhy,
        action: dict.errLinkClosedNext,
      };
    case "REPLIES_CLOSED":
      return {
        title: dict.errRepliesClosedTitle,
        reason: dict.errRepliesClosedWhy,
        action: dict.errRepliesClosedNext,
      };
    case "GENERAL_CLOSED":
      return {
        title: dict.errGeneralClosedTitle,
        reason: dict.errGeneralClosedWhy,
        action: dict.errGeneralClosedNext,
      };
    case "EVENT_FULL":
      return {
        title: dict.eventFull,
        reason: dict.errEventFullWhy,
        action: dict.errEventFullNext,
      };
    // Phase 3 (M5): the seating toggle refusals — the Settings
    // toggle shows these when the server refuses (the OFF case is
    // normally unreachable from the UI: the button is disabled with
    // the count while seats are booked).
    case "SEATING_HAS_BOOKINGS":
      return {
        title: dict.seatingOffRefusedTitle,
        reason: dict.seatingOffRefusedWhy,
        action: dict.errorNext,
      };
    case "DEADLINE_AFTER_EVENT":
      return {
        title: dict.numbersDeadline,
        reason: dict.deadlineAfterEventWhy,
        action: dict.errorNext,
      };
    case "SEATING_NEEDS_HALL":
      return {
        title: dict.seatingNeedsHallTitle,
        reason: dict.seatingNeedsHallWhy,
        action: dict.errorNext,
      };
    case "EVENT_DELETED":
      return {
        title: dict.eventDeletedTitle,
        reason: dict.errEventDeletedWhy,
        action: dict.errEventDeletedNext,
      };
    case "GUEST_REMOVED":
      return {
        title: dict.guestRemovedTitle,
        reason: dict.errGuestRemovedWhy,
        action: dict.errGuestRemovedNext,
      };
    case "NO_KEY":
      return {
        title: dict.errNoKeyTitle,
        reason: dict.errNoKeyWhy,
        action: dict.errNoKeyNext,
      };
    case "WRONG_RECOVERY_CODE":
      return {
        title: dict.errWrongRecoveryTitle,
        reason: dict.errWrongRecoveryWhy,
        action: dict.errWrongRecoveryNext,
      };
    case "WRONG_SECRET":
      return {
        title: dict.invalidHostLinkTitle,
        reason: dict.invalidHostLinkWhy,
        action: dict.errForbiddenNext,
      };
    // Host accounts (v2.11, Phase 3).
    case "INVALID_CREDENTIALS":
      return {
        title: dict.accountWrong,
        reason: dict.accountWrongWhy,
        action: dict.accountForgot,
      };
    case "ACCOUNT_EXISTS":
      return {
        title: dict.accountExists,
        reason: dict.accountExistsWhy,
        action: dict.accountSignIn,
      };
    case "CSRF_FAILED":
      return {
        title: dict.csrfTitle,
        reason: dict.csrfWhy,
        action: dict.csrfNext,
      };
    case "ALREADY_CLAIMED":
      return {
        title: dict.accountClaimedByOther,
        reason: dict.accountClaimedByOtherWhy,
        action: dict.accountClaimedByOtherNext,
      };
    case "WRONG_RESET_CODE":
      return {
        title: dict.accountWrongReset,
        reason: dict.accountWrongResetWhy,
        action: dict.accountWrongResetNext,
      };
    case "RULE_CONFLICT":
      return {
        title: dict.errRuleConflictTitle,
        reason: dict.errRuleConflictWhy,
        action: dict.errRuleConflictNext,
      };
    case "RULE_NOT_FOUND":
      return {
        title: dict.errRuleNotFoundTitle,
        reason: dict.errRuleNotFoundWhy,
        action: dict.errRuleNotFoundNext,
      };
    case "EVENT_NOT_PUBLISHED":
      return {
        title: dict.errNotPublishedTitle,
        reason: dict.errNotPublishedWhy,
        action: dict.errNotPublishedNext,
      };
    case "ENTITLEMENT_REQUIRED":
      return {
        title: dict.errEntitlementTitle,
        reason: dict.errEntitlementWhy,
        action: dict.errEntitlementNext,
      };
    case "GUEST_CAP_EXCEEDED":
      return {
        title: dict.errGuestCapTitle,
        reason: dict.errGuestCapWhy,
        action: dict.errGuestCapNext,
      };
    case "OWNER_ACCOUNT_REQUIRED":
      return {
        title: dict.errOwnerAccountTitle,
        reason: dict.errOwnerAccountWhy,
        action: dict.errOwnerAccountNext,
      };
    case "ACCOUNT_REQUIRED":
      return {
        title: dict.errAccountRequiredTitle,
        reason: dict.errAccountRequiredWhy,
        action: dict.errAccountRequiredNext,
      };
    case "DRAFT_LIMIT":
      return {
        title: dict.errDraftLimitTitle,
        reason: dict.errDraftLimitWhy,
        action: dict.errDraftLimitNext,
      };
    case "EVENT_CANCELLED":
      return {
        title: dict.errEventCancelledTitle,
        reason: dict.errEventCancelledWhy,
        action: dict.errEventCancelledNext,
      };
    case "DRAFT_GUEST_CAP_EXCEEDED":
      return {
        title: dict.errDraftCapTitle,
        reason: dict.errDraftCapWhy,
        action: dict.errDraftCapNext,
      };
    case "EVENT_CONSUMED":
      return {
        title: dict.errEventConsumedTitle,
        reason: dict.errEventConsumedWhy,
        action: dict.errEventConsumedNext,
      };
    case "EVENT_SPAN_LIMIT":
      return {
        title: dict.errEventSpanTitle,
        reason: dict.errEventSpanWhy,
        action: dict.errEventSpanNext,
      };
    case "OPERATOR_REQUIRED":
      return { title: dict.errOperatorTitle, reason: dict.errOperatorWhy, action: dict.errOperatorNext };
    case "STEP_UP_REQUIRED":
      return { title: dict.errStepUpTitle, reason: dict.errStepUpWhy, action: dict.errStepUpNext };
    case "PASSWORD_CONFIRM_FAILED":
      return { title: dict.errPasswordConfirmTitle, reason: dict.errPasswordConfirmWhy, action: dict.errPasswordConfirmNext };
    case "PASSWORD_CONFIRM_UNAVAILABLE":
      return { title: dict.errPasswordUnavailableTitle, reason: dict.errPasswordUnavailableWhy, action: dict.errPasswordUnavailableNext };
    case "ERASURE_ALREADY_REQUESTED":
      return { title: dict.errErasureAlreadyTitle, reason: dict.errErasureAlreadyWhy, action: dict.errErasureAlreadyNext };
    case "ERASURE_BLOCKED":
      return { title: dict.errErasureBlockedTitle, reason: dict.errErasureBlockedWhy, action: dict.errErasureBlockedNext };
    case "ERASURE_REQUEST_NOT_FOUND":
      return { title: dict.errErasureNotFoundTitle, reason: dict.errErasureNotFoundWhy, action: dict.errErasureNotFoundNext };
    // Market-gaps2 slice B operator codes reuse the nearest copy.
    case "ERASURE_NOT_REVIEWED":
    case "ERASURE_CONFIRM_REQUIRED":
      return { title: dict.errErasureBlockedTitle, reason: dict.errErasureBlockedWhy, action: dict.errErasureBlockedNext };
    case "SUPPORT_EVENT_NOT_OWNED":
    case "SUPPORT_GRANT_NOT_FOUND":
    case "SUPPORT_GRANT_EXPIRED":
    case "SUPPORT_GRANT_REVOKED":
      return { title: dict.errOperatorTitle, reason: dict.errOperatorWhy, action: dict.errOperatorNext };
    case "OPERATOR_PASSKEY_REQUIRED":
      return { title: dict.errPasskeyTitle, reason: dict.errPasskeyWhy, action: dict.errPasskeyNext };
    case "REASON_REQUIRED":
      return { title: dict.errReasonTitle, reason: dict.errReasonWhy, action: dict.errReasonNext };
    case "PASS_NOT_FOUND":
      return { title: dict.errPassNotFoundTitle, reason: dict.errPassNotFoundWhy, action: dict.errPassNotFoundNext };
    case "PASS_STATE_CONFLICT":
      return { title: dict.errPassStateTitle, reason: dict.errPassStateWhy, action: dict.errPassStateNext };
    case "ACCOUNT_NOT_FOUND":
      return { title: dict.errAccountNotFoundTitle, reason: dict.errAccountNotFoundWhy, action: dict.errAccountNotFoundNext };
    case "ACTIVATION_CODE_INVALID":
      return { title: dict.errActivationInvalidTitle, reason: dict.errActivationInvalidWhy, action: dict.errActivationInvalidNext };
    case "ACTIVATION_CODE_USED":
      return { title: dict.errActivationUsedTitle, reason: dict.errActivationUsedWhy, action: dict.errActivationUsedNext };
    case "ACTIVATION_CODE_EXPIRED":
      return { title: dict.errActivationExpiredTitle, reason: dict.errActivationExpiredWhy, action: dict.errActivationExpiredNext };
    case "HOLD_REQUEST_NOT_FOUND":
      return {
        title: dict.errHoldRequestNotFoundTitle,
        reason: dict.errHoldRequestNotFoundWhy,
        action: dict.errHoldRequestNotFoundNext,
      };
    default:
      break;
  }
  // Unknown code: fall back to the status, never to a bare error.
  if (status === 403)
    return {
      title: dict.errForbiddenTitle,
      reason: dict.errForbiddenWhy,
      action: dict.errForbiddenNext,
    };
  if (status === 404)
    return {
      title: dict.notFoundTitle,
      reason: dict.notFoundWhy,
      action: dict.notFoundBack,
    };
  if (status === 410)
    return {
      title: dict.eventDeletedTitle,
      reason: dict.errEventDeletedWhy,
      action: dict.errEventDeletedNext,
    };
  return {
    title: dict.errorTitle,
    reason: dict.errorWhy,
    action: dict.errorNext,
  };
}
