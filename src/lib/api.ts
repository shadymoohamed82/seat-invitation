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
import { z } from "zod";
import {
  clientIdentity,
  isRateLimited,
  type RateLimitPresetName,
} from "@/lib/rate-limit";
import { accountIdFromCookie } from "@/lib/host-accounts";
import { BookingError } from "@/lib/booking";
import { ERROR_CODES, bookingErrorDef, type ErrorCode } from "@/lib/error-codes";
import { logError } from "@/lib/logger";
import { tokenSchema } from "@/lib/sanitize";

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
export async function checkRateLimit(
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
  let raw: unknown;
  try {
    raw = await req.json();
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

/** Route, when the caller knows it (for the structured log line). */
export function handleError(err: unknown, route?: string): NextResponse {
  if (err instanceof BookingError) {
    const def = bookingErrorDef(err);
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: def.status },
    );
  }
  if (err instanceof Error) {
    // A plain Error from a service is a client-visible error with a
    // reason (the standing rule: every error states WHAT/WHY/WHAT
    // NEXT). The code is mapped from the message — services that need
    // a precise code should throw BookingError (or a coded error)
    // instead of a plain Error; unmapped messages keep the old 400
    // behaviour with VALIDATION_FAILED so no route changes status.
    // It is also logged, so a service bug that throws plain Errors
    // shows up in the structured log as api.error.
    const msg = err.message;
    const code: ErrorCode = /not found/i.test(msg)
      ? "NOT_FOUND"
      : "VALIDATION_FAILED";
    const status = code === "NOT_FOUND" ? 404 : 400;
    logError("api.error", { route, code, message: msg });
    return errorResponse(msg, status, code);
  }
  logError("api.error", { route, code: "INTERNAL_ERROR", message: "Unknown error" });
  return errorResponse("Unknown error", 500, "INTERNAL_ERROR");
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
