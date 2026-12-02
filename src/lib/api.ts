/**
 * API helpers — every mutation route goes through these:
 * - rate limiting (429 + Retry-After) before any work,
 * - zod validation of the body (400 on bad input),
 * - BookingError → 409 with a machine-readable code the client shows.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  clientIdentity,
  isRateLimited,
  type RateLimitPresetName,
} from "@/lib/rate-limit";
import { BookingError } from "@/lib/booking";
import { tokenSchema } from "@/lib/sanitize";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function errorResponse(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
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
    { error: "Too many requests — please try again shortly" },
    { status: 429 },
  );
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

export function checkRateLimit(
  req: NextRequest,
  preset: RateLimitPresetName,
  scope: string,
): NextResponse | null {
  const result = isRateLimited(
    `${preset}:${scope}:${clientIdentity(req)}`,
    preset,
  );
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
    return { ok: false, response: errorResponse("Invalid JSON body", 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: errorResponse(
        parsed.error.issues.map((i) => i.message).join("; "),
        400,
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

export function handleError(err: unknown): NextResponse {
  if (err instanceof BookingError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: 409 },
    );
  }
  if (err instanceof Error) {
    return errorResponse(err.message, 400);
  }
  return errorResponse("Unknown error", 500);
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
    ),
  };
}
