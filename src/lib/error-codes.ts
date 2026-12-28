/**
 * Unified API error codes — the ONE central registry (v2.7, architecture round).
 *
 * Every API error returns `{ error, code, ... }` with `code` from this
 * registry. The frontend translates CODES via its dictionary — it must
 * never match on the English `error` string (the old
 * `translateKnownMessage` pattern in the components is the thing this
 * replaces; the server side of that migration is this file + api.ts,
 * the component side belongs to the frontend agent).
 *
 * Rules:
 * - A code is SCREAMING_SNAKE, stable forever once shipped (a client
 * may switch on it). Never rename a code; add a new one instead.
 * - `message` here is the English developer-facing text. It is NOT
 * user copy: user-facing wording lives in the frontend dictionary,
 * keyed by code.
 * - `status` is the HTTP status the code is answered with.
 */

/** The booking engine's typed error (moved here from booking.ts,
 * step 0d — shared error vocabulary, so seating-rules, hold-requests
 * and api.ts can use it without importing the booking engine, which
 * is what made booking.ts <-> seating-rules.ts a value cycle).
 * Same class, same codes, same handleError mapping. */
export class BookingError extends Error {
  constructor(
    public code:
      | "SEAT_UNAVAILABLE"
      | "SEAT_HELD"
      | "NO_VALID_HOLD"
      | "PARTY_LIMIT"
      | "PARTY_SHORTFALL"
      | "GUEST_NOT_FOUND"
      | "GUEST_DECLINED"
      | "EVENT_NOT_FOUND"
      | "NOT_APPROVED"
      | "NOT_YOUR_SEAT"
      | "FROZEN"
      | "KEEP_APART"
      | "WRONG_HALL"
      | "RULE_CONFLICT"
      | "ACCESSIBLE_HELD",
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

/** The storage quota guard's typed error (lifecycle L5): services
 *  that throw (halls) raise this instead of a plain Error, so
 *  handleError answers the named 413, never a 500. */
export class StorageQuotaError extends Error {
  readonly code = "STORAGE_QUOTA_EXCEEDED" as const;
  constructor(public scope: "account" | "event") {
    super(
      "Your photos have reached their storage limit — remove a photo from an older event or hall, then try again.",
    );
    this.name = "StorageQuotaError";
  }
}

export interface ErrorCodeDef {
  code: string;
  status: number;
  message: string;
}

function def(code: string, status: number, message: string): ErrorCodeDef {
  return { code, status, message };
}

export const ERROR_CODES = {
  // Generic / transport
  VALIDATION_FAILED: def("VALIDATION_FAILED", 400, "The request was not valid."),
  INVALID_JSON: def("INVALID_JSON", 400, "The request body is not valid JSON."),
  INVALID_TOKEN: def("INVALID_TOKEN", 400, "This invitation link doesn't work — the link may be mistyped, revoked by the host, or expired. Ask the host for a fresh link."),
  NOT_FOUND: def("NOT_FOUND", 404, "Not found."),
  EVENT_NOT_FOUND: def("EVENT_NOT_FOUND", 404, "Event not found."),
  GUEST_NOT_FOUND: def("GUEST_NOT_FOUND", 404, "Guest not found."),
  FORBIDDEN: def("FORBIDDEN", 403, "This needs the management link — open the dashboard from your management link and try again."),
  UNAUTHORIZED: def("UNAUTHORIZED", 401, "Sign-in is required."),
  RATE_LIMITED: def("RATE_LIMITED", 429, "Too many requests — please try again shortly."),
  METHOD_NOT_ALLOWED: def("METHOD_NOT_ALLOWED", 405, "Method not allowed."),
  INTERNAL_ERROR: def("INTERNAL_ERROR", 500, "Something went wrong on our side — please try again."),
  // Booking engine (BookingError codes — the same strings booking.ts throws)
  SEAT_UNAVAILABLE: def("SEAT_UNAVAILABLE", 409, "That seat was just taken — please pick another."),
  SEAT_HELD: def("SEAT_HELD", 409, "That seat is held by another guest right now — it frees up if they don't confirm."),
  NO_VALID_HOLD: def("NO_VALID_HOLD", 409, "The hold on that seat has expired — please pick the seat again."),
  PARTY_LIMIT: def("PARTY_LIMIT", 409, "This invitation covers only that many seats."),
  PARTY_SHORTFALL: def("PARTY_SHORTFALL", 409, "The seats picked are fewer than this invitation covers."),
  GUEST_DECLINED: def("GUEST_DECLINED", 409, "This guest declined the invitation."),
  ALREADY_REPLIED: def("ALREADY_REPLIED", 409, "A reply under this name is already recorded for this event."),
  NOT_APPROVED: def("NOT_APPROVED", 409, "The host hasn't approved this invitation yet."),
  NOT_YOUR_SEAT: def("NOT_YOUR_SEAT", 409, "That seat isn't yours to change."),
  FROZEN: def("FROZEN", 409, "Meal and seat choices are closed — ask the host."),
  WRONG_HALL: def("WRONG_HALL", 409, "That seat is in the other hall — please pick a seat in your hall, or ask the host."),
  KEEP_APART: def("KEEP_APART", 409, "That table holds a guest you must not sit with — please pick another table, or ask the host."),
  ACCESSIBLE_HELD: def("ACCESSIBLE_HELD", 409, "That seat is kept free for a guest who asked for step-free access — please pick another seat."),
  // Control dial (v2.7): self-pick in approval mode — the pick waits for the host.
  HOLD_PENDING: def("HOLD_PENDING", 202, "Your seat pick is waiting for the host to approve it."),
  // Door / check-in
  WRONG_PIN: def("WRONG_PIN", 403, "That door PIN is wrong — try again."),
  DOOR_CREDENTIAL_REQUIRED: def("DOOR_CREDENTIAL_REQUIRED", 403, "This door needs its door link — ask the host for the door link for this event."),
  HOST_SECRET_CONFLICT: def("HOST_SECRET_CONFLICT", 409, "The management link was just regenerated — use the newest link."),
  NOT_CONFIRMED: def("NOT_CONFIRMED", 409, "This guest hasn't confirmed yet — they can't check in."),
  // Notes round 2: an operation id replayed with a DIFFERENT
  // payload (another guest/method/event) — never the first result.
  CONFLICT: def("CONFLICT", 409, "This operation id was already used for a different check-in."),
  EVENT_FINISHED: def("EVENT_FINISHED", 409, "This event is finished — check-in is closed."),
  UNKNOWN_ENTRY_CODE: def("UNKNOWN_ENTRY_CODE", 404, "Unknown entry code."),
  // Door mode (full-team round, Phase 2): the mode-change lock —
  // once the first guest has entered, the door rule is frozen.
  DOOR_MODE_LOCKED: def("DOOR_MODE_LOCKED", 409, "The door has started — the door rule is locked now."),
  // Numbers deadline (lifecycle D3, wired Recovery Phase 2 A): a
  // deadline after the event can never freeze anything before the
  // night — refused by name, nothing in the save is written.
  DEADLINE_AFTER_EVENT: def("DEADLINE_AFTER_EVENT", 400, "That deadline is after the event itself — pick a time before it."),
  // Phase 3 (M5): the seating toggle refusals. Turning seating OFF
  // while guests hold seats would silently unseat them; turning it
  // ON with no hall has no layout to rebuild from. Both are 409s
  // with a reason, never silent no-ops.
  SEATING_HAS_BOOKINGS: def("SEATING_HAS_BOOKINGS", 409, "Guests already have seats — remove their seats first, then turn seating off."),
  SEATING_NEEDS_HALL: def("SEATING_NEEDS_HALL", 409, "Seating needs a hall — add a hall first."),
  // General link / waiting room
  GENERAL_CLOSED: def("GENERAL_CLOSED", 409, "This invitation link is closed — ask the host for your personal invitation link."),
  EVENT_FULL: def("EVENT_FULL", 409, "This event is full."),
  // Tombstones
  EVENT_DELETED: def("EVENT_DELETED", 410, "Event was deleted by the host."),
  GUEST_REMOVED: def("GUEST_REMOVED", 410, "This guest was removed by the host."),
  // Vision (pluggable, honestly inert without a key)
  NO_KEY: def("NO_KEY", 503, "Photo reading is unavailable — no vision API key is configured."),
  // Photo / Vision ownership (ATLAS W2-05, D-OA2): both routes were
  // anonymous — anyone could spend the Gemini quota or overwrite a
  // shared hall's photo. Named 403s, EN+AR copy in the dictionaries.
  VISION_HOST_REQUIRED: def("VISION_HOST_REQUIRED", 403, "Photo reading needs the host — sign in, or open it from your management link, and try again."),
  VENUE_PHOTO_HOST_REQUIRED: def("VENUE_PHOTO_HOST_REQUIRED", 403, "This hall photo needs the host — sign in, or open it from your management link, and try again."),
  VENUE_PHOTO_SHARED: def("VENUE_PHOTO_SHARED", 403, "This is a shared hall — add your photo from your event's settings so it belongs to your event only."),
  // Storage quota guard (lifecycle L5). Host-surface only: a photo
  // write that would grow the account/event past its stored-photo
  // cap. Guests and the door never see it; existing photos keep
  // serving. No price/upgrade wording — caps are safety rails.
  // Design directions (S3 step 3): a direction is a new version
  // of a saved design, so asking before version 1 exists is a
  // plain 409 with the next step named. Host-surface only.
  NO_DESIGN_HEAD: def("NO_DESIGN_HEAD", 409, "Save your current invitation as the first design version, then ask for other directions."),
  STORAGE_QUOTA_EXCEEDED: def("STORAGE_QUOTA_EXCEEDED", 413, "Your photos have reached their storage limit — remove a photo from an older event or hall, then try again."),
  // Auth / recovery / deputy
  WRONG_RECOVERY_CODE: def("WRONG_RECOVERY_CODE", 403, "That recovery code is wrong."),
  WRONG_SECRET: def("WRONG_SECRET", 403, "That management link is wrong."),
  // Host accounts (v2.11, Phase 3)
  ACCOUNT_EXISTS: def("ACCOUNT_EXISTS", 409, "An account with this email already exists — sign in instead."),
  INVALID_CREDENTIALS: def("INVALID_CREDENTIALS", 401, "That email or password is wrong — check both and try again."),
  CSRF_FAILED: def("CSRF_FAILED", 403, "That change could not be verified as coming from this page — reload and try again."),
  ALREADY_CLAIMED: def("ALREADY_CLAIMED", 409, "This event already belongs to another account."),
  WRONG_RESET_CODE: def("WRONG_RESET_CODE", 403, "That reset code is wrong."),
  SESSION_NOT_FOUND: def("SESSION_NOT_FOUND", 404, "That session is not signed in anymore."),
  // Seating rules (v2.7)
  RULE_CONFLICT: def("RULE_CONFLICT", 409, "That seating rule conflicts with an existing rule."),
  RULE_NOT_FOUND: def("RULE_NOT_FOUND", 404, "Seating rule not found."),
  // Hold requests (v2.7 control dial)
  HOLD_REQUEST_NOT_FOUND: def("HOLD_REQUEST_NOT_FOUND", 404, "Seat-pick request not found."),
  // Bulk undo (ATLAS W2-06)
  BULK_UNDO_UNAVAILABLE: def("BULK_UNDO_UNAVAILABLE", 409, "That bulk change can no longer be undone."),
  // Access control (slice 1, publish boundary). EVENT_NOT_PUBLISHED
  // is the ONLY code a guest or door surface may ever see from the
  // lock: neutral, no price, no payment, no registration wording —
  // guests never learn the host's billing state (slice A §2.4).
  // The other three are host-surface codes (publish/export).
  EVENT_NOT_PUBLISHED: def("EVENT_NOT_PUBLISHED", 403, "This invitation isn't open yet — please check with the host."),
  ENTITLEMENT_REQUIRED: def("ENTITLEMENT_REQUIRED", 403, "This event needs a pass before it can open to guests."),
  GUEST_CAP_EXCEEDED: def("GUEST_CAP_EXCEEDED", 403, "This event has more guests than the pass covers."),
  OWNER_ACCOUNT_REQUIRED: def("OWNER_ACCOUNT_REQUIRED", 403, "Only the event owner's account can do this — sign in as the owner and try again."),
  // Access control (slice 2, account-to-create). Host-surface
  // codes: the register wall / draft state renders them; guests
  // and the door never see either.
  ACCOUNT_REQUIRED: def("ACCOUNT_REQUIRED", 403, "Create a free account to start your event — your draft stays private until you open it to guests."),
  DRAFT_LIMIT: def("DRAFT_LIMIT", 403, "You already have a private draft — open it to your guests, or finish it, before starting another."),
  // Access control (slice 3, cap + lifecycle). EVENT_CANCELLED is
  // guest/door-visible and calm: no price, no payment, no blame.
  // The other three are host-surface codes.
  EVENT_CANCELLED: def("EVENT_CANCELLED", 403, "This event has been cancelled — please check with the host."),
  DRAFT_GUEST_CAP_EXCEEDED: def("DRAFT_GUEST_CAP_EXCEEDED", 403, "A private draft holds up to 600 guests — open the event to your guests, or trim the list, before adding more."),
  EVENT_CONSUMED: def("EVENT_CONSUMED", 403, "This night has already happened, so it cannot be moved or reopened — duplicate it to start the next one."),
  EVENT_SPAN_LIMIT: def("EVENT_SPAN_LIMIT", 403, "This event was opened more than a year before its new date — ask us to extend it, free, before moving it that far."),
  // Access control (slice 4, operator). Operator-surface codes only:
  // guests, door and hosts never see these. OPERATOR_REQUIRED is
  // the flat refusal for every non-operator, anonymous included.
  OPERATOR_REQUIRED: def("OPERATOR_REQUIRED", 403, "This area is for the operator only."),
  STEP_UP_REQUIRED: def("STEP_UP_REQUIRED", 403, "Confirm it is you again before this change — your confirmation has expired."),
  OPERATOR_PASSKEY_REQUIRED: def("OPERATOR_PASSKEY_REQUIRED", 403, "This needs the operator passkey — password confirmation is not enough once the lock is live."),
  REASON_REQUIRED: def("REASON_REQUIRED", 400, "Write the reason for this change — it goes in the audit log."),
  PASS_NOT_FOUND: def("PASS_NOT_FOUND", 404, "That pass was not found."),
  PASS_STATE_CONFLICT: def("PASS_STATE_CONFLICT", 409, "That pass cannot change that way in its current state."),
  ACCOUNT_NOT_FOUND: def("ACCOUNT_NOT_FOUND", 404, "That account was not found."),
  // Access control (slice 6, manual activation). Host/operator
  // codes only — guests and the door never see them.
  // ACTIVATION_CODE_INVALID is deliberately generic: unknown
  // code, wrong account and wrong event are indistinguishable.
  ACTIVATION_CODE_INVALID: def("ACTIVATION_CODE_INVALID", 403, "That activation code does not match this event."),
  ACTIVATION_CODE_USED: def("ACTIVATION_CODE_USED", 409, "That activation code has already opened this event."),
  ACTIVATION_CODE_EXPIRED: def("ACTIVATION_CODE_EXPIRED", 410, "That activation code has expired — ask us for a new one."),
  // Link lifetime (market2 slice A). Both guest-visible and calm:
  // no price, no payment, no registration wording, ever.
  LINK_CLOSED: def("LINK_CLOSED", 410, "This invitation link has closed — please check with the host."),
  REPLIES_CLOSED: def("REPLIES_CLOSED", 409, "Replies for this event have closed — please check with the host."),
  // Account data rights (market gap 9.10). Host-surface codes only:
  // guests and the door never see them. Export/erasure need a fresh
  // password confirmation; an OAuth-only account has no password to
  // confirm with and is told so by name, never silently passed.
  PASSWORD_CONFIRM_FAILED: def("PASSWORD_CONFIRM_FAILED", 403, "That password is wrong — check it and try again."),
  PASSWORD_CONFIRM_UNAVAILABLE: def("PASSWORD_CONFIRM_UNAVAILABLE", 403, "This account signs in without a password, so this step cannot be confirmed here — ask us and we will do it with you."),
  ERASURE_ALREADY_REQUESTED: def("ERASURE_ALREADY_REQUESTED", 409, "You already have an erasure request waiting — you can cancel it below."),
  ERASURE_BLOCKED: def("ERASURE_BLOCKED", 409, "This account cannot be erased from here."),
  ERASURE_REQUEST_NOT_FOUND: def("ERASURE_REQUEST_NOT_FOUND", 404, "There is no erasure request waiting."),
  // Erasure execution + support break-glass (market-gaps2 slice B).
  // Operator-surface codes only — guests/door/hosts never see them.
  ERASURE_NOT_REVIEWED: def("ERASURE_NOT_REVIEWED", 409, "This erasure request has not been approved — review it first."),
  ERASURE_CONFIRM_REQUIRED: def("ERASURE_CONFIRM_REQUIRED", 400, "Type ERASE to confirm this erasure."),
  SUPPORT_EVENT_NOT_OWNED: def("SUPPORT_EVENT_NOT_OWNED", 409, "Support access needs an event owned by an account — use the recovery path for legacy events."),
  SUPPORT_GRANT_NOT_FOUND: def("SUPPORT_GRANT_NOT_FOUND", 404, "That support grant was not found."),
  SUPPORT_GRANT_EXPIRED: def("SUPPORT_GRANT_EXPIRED", 403, "That support grant has expired — grant a new one with a fresh reason."),
  SUPPORT_GRANT_REVOKED: def("SUPPORT_GRANT_REVOKED", 403, "That support grant was ended — grant a new one with a fresh reason."),
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

/** Is `code` a code this registry knows? Guards against typos at call sites. */
export function isKnownErrorCode(code: string): code is ErrorCode {
  return code in ERROR_CODES;
}

/** The registry entry for a BookingError code (all BookingError codes are registered). */
export function bookingErrorDef(err: BookingError): ErrorCodeDef {
  return ERROR_CODES[err.code as ErrorCode] ?? ERROR_CODES.INTERNAL_ERROR;
}
