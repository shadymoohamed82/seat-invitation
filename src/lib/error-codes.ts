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
      | "RULE_CONFLICT"
      | "ACCESSIBLE_HELD",
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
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
  FORBIDDEN: def("FORBIDDEN", 403, "This needs the host link — open the dashboard from your host link and try again."),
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
  NOT_APPROVED: def("NOT_APPROVED", 409, "The host hasn't approved this invitation yet."),
  NOT_YOUR_SEAT: def("NOT_YOUR_SEAT", 409, "That seat isn't yours to change."),
  FROZEN: def("FROZEN", 409, "Meal and seat choices are closed — ask the host."),
  KEEP_APART: def("KEEP_APART", 409, "That table holds a guest you must not sit with — please pick another table, or ask the host."),
  ACCESSIBLE_HELD: def("ACCESSIBLE_HELD", 409, "That seat is kept free for a guest who asked for step-free access — please pick another seat."),
  // Control dial (v2.7): self-pick in approval mode — the pick waits for the host.
  HOLD_PENDING: def("HOLD_PENDING", 202, "Your seat pick is waiting for the host to approve it."),
  // Door / check-in
  WRONG_PIN: def("WRONG_PIN", 403, "That door PIN is wrong — try again."),
  NOT_CONFIRMED: def("NOT_CONFIRMED", 409, "This guest hasn't confirmed yet — they can't check in."),
  EVENT_FINISHED: def("EVENT_FINISHED", 409, "This event is finished — check-in is closed."),
  UNKNOWN_ENTRY_CODE: def("UNKNOWN_ENTRY_CODE", 404, "Unknown entry code."),
  // Door mode (full-team round, Phase 2): the mode-change lock —
  // once the first guest has entered, the door rule is frozen.
  DOOR_MODE_LOCKED: def("DOOR_MODE_LOCKED", 409, "The door has started — the door rule is locked now."),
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
  // Auth / recovery / deputy
  WRONG_RECOVERY_CODE: def("WRONG_RECOVERY_CODE", 403, "That recovery code is wrong."),
  WRONG_SECRET: def("WRONG_SECRET", 403, "That host link is wrong."),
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
