/**
 * API helpers — every mutation route goes through these:
 * - rate limiting (429 + Retry-After) before any work,
 * - zod validation of the body (400 on bad input),
 * - BookingError → 409 with a machine-readable code the client shows.
 *
 * v2.7: every error response now carries a `code` from the ONE central
 * registry in ./error-codes.ts — `{ error, code }` — and errors are
 * logged as structured JSON (see ./logger.ts). The frontend translates
 * CODES via its dictionary; it must never match on the English `error`
 * string. `error` stays in the payload for compatibility (and as the
 * developer-facing text), but it is not user copy.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "@/lib/zod";
import {
  clientIdentity,
  isRateLimited,
  type RateLimitPresetName,
} from "@/lib/rate-limit";
import { accountIdFromCookie } from "@/lib/host-accounts";
import {
  BookingError,
  ERROR_CODES,
  StorageQuotaError,
  bookingErrorDef,
  type ErrorCode,
} from "@/lib/error-codes";
import { logError } from "@/lib/logger";
import { tokenSchema } from "@/lib/sanitize";
import { readLimitedBody } from "@/lib/upload-body";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

/**
 * Error response with a registry code. Callers pass the code; when a
 * caller only has a message, VALIDATION_FAILED / NOT_FOUND / FORBIDDEN
 * cover the generic cases — a bare English string with no code is a
 * bug, not a fallback.
 */
export function errorResponse(
  message: string,
  status = 400,
  code?: ErrorCode,
): NextResponse {
  const resolved: ErrorCode =
    code ?? (status === 404 ? "NOT_FOUND" : status === 403 ? "FORBIDDEN" : "VALIDATION_FAILED");
  return NextResponse.json({ error: message, code: resolved }, { status });
}

/**
 * 410 for a deleted event (v2.4, item 5): the tombstone says the host
 * deleted it, so the client can say so plainly instead of a generic
 * "not found". `deleted: true` + `code: "EVENT_DELETED"` is the
 * machine-readable signal; the name is host-entered data, shown as-is.
 */
export function eventDeletedResponse(eventName: string): NextResponse {
  return NextResponse.json(
    {
      error: "Event was deleted by the host",
      code: "EVENT_DELETED",
      deleted: true,
      eventName,
    },
    { status: 410 },
  );
}

/**
 * 410 for a removed guest (v2.5, B): the tombstone says the host
 * removed THIS guest, so their link says so plainly instead of a
 * generic "Something went wrong". `code: "GUEST_REMOVED"` is the
 * machine-readable signal.
 */
export function guestRemovedResponse(
  eventName: string,
  guestName: string,
): NextResponse {
  return NextResponse.json(
    {
      error: "This guest was removed by the host",
      code: "GUEST_REMOVED",
      deleted: true,
      eventName,
      guestName,
    },
    { status: 410 },
  );
}

export function rateLimitResponse(retryAfterSeconds: number): NextResponse {
  const res = NextResponse.json(
    { error: "Too many requests — please try again shortly", code: "RATE_LIMITED" },
    { status: 429 },
  );
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

/**
 * Per-account rate-limit keying (v2.11, Phase 3 — proposal 3 step 4).
 * When the request carries a valid session, the bucket is keyed
 * `account:<id>` instead of the client IP: one office NAT no longer
 * shares a bucket, and a rotating-IP attacker gets no fresh bucket
 * per IP for account actions. Anonymous requests keep the IP key
 * exactly as before. Best-effort and cheap (one indexed SELECT, no
 * writes — see accountIdFromCookie); any failure falls back to IP.
 */
export async function enforceRateLimit(
  req: NextRequest,
  preset: RateLimitPresetName,
  scope: string,
): Promise<NextResponse | null> {
  let identity = clientIdentity(req);
  try {
    const accountId = await accountIdFromCookie(req);
    if (accountId) identity = `account:${accountId}`;
  } catch {
    // The keying lookup must never fail a request — IP keying stands.
  }
  const result = await isRateLimited(`${preset}:${scope}:${identity}`, preset);
  if (result.limited) return rateLimitResponse(result.retryAfterSeconds);
  return null;
}

export async function parseBody<T>(
  req: NextRequest,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  // Bounded read first (uploads ride JSON as data URLs — logo,
  // hall/wedding photos): Content-Length over the cap rejects
  // without reading, chunked bodies are cut off mid-stream, so no
  // route buffers an unbounded body. 12 MB clears the largest
  // legitimate payload (5 MB logo file as a data URL ≈ 6.7 MB).
  const body = await readLimitedBody(req, 12 * 1024 * 1024);
  if (!body.ok) {
    return {
      ok: false,
      response: errorResponse("That upload is too big — please choose a smaller file.", 413),
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(body.bytes));
  } catch {
    return {
      ok: false,
      response: errorResponse("Invalid JSON body", 400, "INVALID_JSON"),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: errorResponse(
        parsed.error.issues.map((i) => i.message).join("; "),
        400,
        "VALIDATION_FAILED",
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * The plain-Error messages the services are KNOWN to throw as
 * client-visible domain errors (Wave 5, P1-7). handleError returns
 * these — and ONLY these — with their message, code and status.
 * Everything else a plain Error carries (a DB/constraint/driver
 * message, "… failed", an internal invariant) is an internal
 * failure: the client gets 500 INTERNAL_ERROR with the registry's
 * generic text, and the detail goes only to the structured log.
 *
 * Why an allowlist instead of the old "/not found/i → 404, else
 * 400" rule: the old rule returned ANY raw message, so a
 * Postgres/SQLite error ("duplicate key value violates unique
 * constraint …", "SQLITE_CONSTRAINT: …") reached the client verbatim
 * and an internal failure was mislabelled as a client error. The
 * allowlist is fail-CLOSED by design: a service that starts throwing
 * a new plain-Error message answers 500 until the message is added
 * here (or, better, the service throws a BookingError / coded error
 * instead — new domain errors should be coded, not plain).
 *
 * The list below is the complete audit of `throw new Error` in the
 * service layer as of this change (guests / events / venues /
 * duplicate / custom-venue / seating-rules / keep-apart /
 * host-accounts / host-recovery / photo / parse-venue / backup /
 * organizer-profiles).
 * VisionError and the register route's "already exists" check never
 * reach handleError (their routes answer them first). Messages that
 * end in "failed" ("Event creation failed", "Venue creation failed",
 * "Registration failed", "Host secret could not be created") are
 * DELIBERATELY absent: they are internal failures with no
 * user-actionable content, so they answer 500.
 */
type KnownPlainError = { code: ErrorCode; status: number };
const KNOWN_PLAIN_ERRORS = new Map<string, KnownPlainError>([
  // Not-found (404). Routes mostly answer these themselves with
  // errorResponse; the services throw the same strings, so a service
  // throw through handleError must agree with the route.
  ["Event not found", { code: "NOT_FOUND", status: 404 }],
  ["Guest not found", { code: "NOT_FOUND", status: 404 }],
  ["Venue not found", { code: "NOT_FOUND", status: 404 }],
  // O4 (organizer profile): a default hall that is not a real hall
  // is a 400, not a 404 — the hall is a field value, not the
  // resource being written.
  [
    "That default hall could not be found — pick it from the list.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  // Step 4 (organizer profile): the server-side logo gates throw
  // these dict sentences from upsertOrganizerProfile, so the PUT
  // route answers 400 VALIDATION_FAILED with the reason, not 500.
  [
    "That logo is too small — at least 256 px on the short side, or it turns blurry.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "That logo is too wide or too tall to read as a mark — a square-ish image works best.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "That file is not an image. Choose a PNG, JPG, WebP or SVG file.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "That image could not be read. Try another file.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  // Validation-style domain errors (400 VALIDATION_FAILED).
  ["Name is required", { code: "VALIDATION_FAILED", status: 400 }],
  ["General link is closed for this event", { code: "VALIDATION_FAILED", status: 400 }],
  ["This event is full", { code: "VALIDATION_FAILED", status: 400 }],
  ["That date could not be read — pick it from the calendar", { code: "VALIDATION_FAILED", status: 400 }],
  ["That date is in the past.", { code: "VALIDATION_FAILED", status: 400 }],
  ["That deadline is not a valid date and time.", { code: "VALIDATION_FAILED", status: 400 }],
  // Numbers-deadline lifecycle (D3): creation + settings refuse a
  // deadline after the event by name, never a bare 500.
  ["That deadline is after the event itself — pick a time before it.", { code: "DEADLINE_AFTER_EVENT", status: 400 }],
  ["That description is too long — at most 500 characters.", { code: "VALIDATION_FAILED", status: 400 }],
  ["pickMode must be instant or approval.", { code: "VALIDATION_FAILED", status: 400 }],
  ["doorMode must be qr or name-list.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "The door has started — changing the rule mid-night would confuse the door team.",
    { code: "DOOR_MODE_LOCKED", status: 409 },
  ],
  // Phase 3 (M5): the seating toggle refusals (setEventSeating
  // throws these exact strings; the route answers the code).
  [
    "Guests already have seats — remove their seats first, then turn seating off.",
    { code: "SEATING_HAS_BOOKINGS", status: 409 },
  ],
  [
    "Seating needs a hall — add a hall first.",
    { code: "SEATING_NEEDS_HALL", status: 409 },
  ],
  ["Only a custom hall's map can be changed.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "Seats are already booked — confirm the change to move the map. Booked guests keep their seats where the new map still has them.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Seats are already booked — confirm the change to move the venue. Booked guests keep their seats where the new hall still has them.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Refusing to restore into a database that already holds events — point DATABASE_PATH at an empty scratch database, or pass force to overwrite it.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "That file is not a seat-invitation backup (kind/version mismatch).",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Backup checksum mismatch — the file is corrupt or was edited. Refusing to restore.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["Could not process this photo.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Name the deputy first.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "The deputy's name is too long — at most 120 characters.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "An email and a password of at least 12 characters are needed.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  // Reached via handleError only when a route does not pre-check it
  // (the register route answers this itself as 409 ACCOUNT_EXISTS).
  [
    "An account with this email already exists — sign in instead.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  // Seating rules / keep-apart.
  ["Unknown seating rule kind.", { code: "VALIDATION_FAILED", status: 400 }],
  ["The first guest must belong to this event.", { code: "VALIDATION_FAILED", status: 400 }],
  ["A VIP-near-stage rule names one guest only.", { code: "VALIDATION_FAILED", status: 400 }],
  ["This rule needs two guests.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "A guest cannot have a seating rule with themselves.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["Both guests must belong to this event.", { code: "VALIDATION_FAILED", status: 400 }],
  ["That seating rule already exists.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "That guest already has a VIP-near-stage rule.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "A guest cannot be kept apart from themselves.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["Those two guests are already kept apart.", { code: "VALIDATION_FAILED", status: 400 }],
  // Hall-spec problems (validateHallSpec — bare `throw problems[0]`
  // in generateLayout; constants: 30 round tables, 8 long, 300 seats).
  // v2.28: the long floor moved 6→8, the long cap 4→8, the head-table
  // floor 6→8, and square/oval + the two new "too tall" reasons were
  // added — every message validateHallSpec can throw must be here
  // verbatim, or handleError answers it with a 500.
  ["Round tables must be between 0 and 30.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["Round tables hold 6 to 12 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Table groups must list at least one group.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Each table group must hold 1 to 30 tables.", { code: "VALIDATION_FAILED", status: 400 }],
  ["A head table holds 8 to 20 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Long tables must be 0 to 8.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Long tables hold 8 to 20 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Square tables must be between 0 and 30.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Square tables hold 4 to 8 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Oval tables must be between 0 and 15.", { code: "VALIDATION_FAILED", status: 400 }],
  ["Oval tables hold 6 to 10 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["VIP tables must be between 0 and 4.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "A dance-floor clearing needs a dance floor — turn the dance floor on first.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["Dance floor must be on or off.", { code: "VALIDATION_FAILED", status: 400 }],
  ["A hall needs at least one table.", { code: "VALIDATION_FAILED", status: 400 }],
  ["There are more VIP tables than round tables.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  [
    "This hall does not fit — too many round tables for the room.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  // Theatre / banquet generators.
  ["A theatre holds 1 to 15 rows.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "Curved rows fit up to 12 rows (240 seats) — use straight rows for 300 seats.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["A theatre row holds 4 to 20 seats.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "VIP rows must be between 0 and the number of rows.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
  ["A banquet holds 1 to 4 long tables.", { code: "VALIDATION_FAILED", status: 400 }],
  [
    "Long tables hold 8 to 20 seats, an even number.",
    { code: "VALIDATION_FAILED", status: 400 },
  ],
]);

/**
 * Domain messages with a dynamic tail — the fixed prefix is the
 * allowlist, the tail is host/validation data (a table label, a seat
 * count, a hall type, a backup column name). Each pattern is anchored
 * so a driver message can never match it by accident.
 */
const KNOWN_PLAIN_ERROR_PATTERNS: RegExp[] = [
  /^This hall cannot be drawn — /,
  /^This hall does not fit — /,
  /^This version draws up to 300 seats — this hall would have \d+\. Use fewer tables or fewer seats per table\.$/,
  /^Unknown hall type: /,
  /^Backup column name refused: [a-z_][a-z0-9_]*$/,
  /^Two tables are called .+\.$/,
  /^Table .+ has an unknown shape\.$/,
  /^Table .+ sits outside the hall\.$/,
  /^Table .+ must hold \d+ to \d+ seats\.$/,
  /^Long table .+ needs an even seat count — seats run down both sides\.$/,
];

/** Route, when the caller knows it (for the structured log line). */
export function handleError(err: unknown, route?: string): NextResponse {
  // Well-Architected: shed load honestly — pool saturation / open
  // circuit is transient capacity, not a 500 bug. 503 + Retry-After
  // lets clients back off instead of hammering a recovering DB.
  if (err instanceof Error && (err.name === "PoolSaturatedError" || err.name === "CircuitOpenError")) {
    logError("api.error", { route, code: "INTERNAL_ERROR", message: err.name });
    const res = errorResponse("We are briefly at capacity — please try again in a moment.", 503, "INTERNAL_ERROR");
    res.headers.set("Retry-After", "2");
    return res;
  }
  if (err instanceof StorageQuotaError) {
    return errorResponse(err.message, 413, err.code);
  }
  if (err instanceof BookingError) {
    const def = bookingErrorDef(err);
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: def.status },
    );
  }
  if (err instanceof Error) {
    const msg = err.message;
    const known =
      KNOWN_PLAIN_ERRORS.get(msg) ??
      (KNOWN_PLAIN_ERROR_PATTERNS.some((re) => re.test(msg))
        ? { code: "VALIDATION_FAILED", status: 400 } as KnownPlainError
        : undefined);
    if (known) {
      logError("api.error", { route, code: known.code, message: msg });
      return errorResponse(msg, known.status, known.code);
    }
    // Unknown plain Error: an internal failure (DB/driver/invariant).
    // NEVER return its message — it can name tables, constraints and
    // values. The client gets the registry's generic 500 text; the
    // detail goes only to the structured server log (truncated so one
    // pathological message cannot flood the log).
    logError("api.error", {
      route,
      code: "INTERNAL_ERROR",
      message: msg.length > 1000 ? `${msg.slice(0, 1000)}…` : msg,
      meta: { errorName: err.name },
    });
    return errorResponse(
      ERROR_CODES.INTERNAL_ERROR.message,
      500,
      "INTERNAL_ERROR",
    );
  }
  logError("api.error", { route, code: "INTERNAL_ERROR", message: "Unknown error" });
  return errorResponse(
    ERROR_CODES.INTERNAL_ERROR.message,
    500,
    "INTERNAL_ERROR",
  );
}

/**
 * Validate an invitation token from a URL path parameter.
 * Tokens are 43-char base64url strings (see src/lib/tokens.ts). Anything
 * else is not a real invitation link — reject it with a clear 400
 * instead of letting it hit the database as a lookup.
 */
export function validateTokenParam(
  token: string,
): { ok: true } | { ok: false; response: NextResponse } {
  const parsed = tokenSchema.safeParse(token);
  if (parsed.success) return { ok: true };
  return {
    ok: false,
    response: errorResponse(
      "This invitation link doesn't work — the link may be mistyped, revoked by the host, or expired. Ask the host to send you a fresh link.",
      400,
      "INVALID_TOKEN",
    ),
  };
}

// Re-exported so routes can name the registry code they return
// without importing error-codes.ts themselves.
export { ERROR_CODES };
export type { ErrorCode };
