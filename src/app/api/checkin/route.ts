import { NextRequest } from "next/server";
import { z } from "zod";
import { checkIn, syncCheckIns, type CheckInEvent } from "@/lib/checkin";
import { checkRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { entryCodeSchema, idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/lib/events";

const eventSchema = z.object({
  operationId: idSchema,
  // Entry codes look like QW-XR95-PP. Anything else is rejected before
  // it reaches the database — a mistyped or hostile code never queries.
  code: entryCodeSchema,
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  deviceLabel: z.string().max(80).optional(),
  // Optional event scope (v1.4, safe alternative to host-gating):
  // a scoped scan only works for that event's codes.
  eventId: idSchema.optional(),
  // v2.5 (B): the door PIN, when the host set one for this event.
  // Wrong or missing PIN → 403, before the code is even looked up.
  pin: z.string().max(20).optional(),
  // Full-team round, Phase 2, door mode — design §5: how the guest
  // entered. The camera scan passes 'qr', the typed code passes
  // 'typed-code'; the server records it on checkin_events.method.
  // Absent (old door devices) reads as the historic 'qr'.
  method: z.enum(["qr", "typed-code"]).optional(),
});

export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "checkin", "checkin");
  if (limited) return limited;
  const body = await parseBody(req, eventSchema);
  if (!body.ok) return body.response;
  try {
    const data = body.data as CheckInEvent & { pin?: string };
    // Door PIN (v2.5, B): only when the scan is scoped to an event
    // whose host set a PIN. An unscoped door device has no event to
    // check a PIN against, exactly as before.
    if (data.eventId) {
      const event = await getEvent(data.eventId);
      if (event?.doorPin && !doorPinMatches(event.doorPin, data.pin)) {
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
    }
    const result = await checkIn(data as CheckInEvent);
    if (!result.ok) {
      // v2.5 (A6): no confirmed booking is a 409 (the code is real,
      // the guest just hasn't confirmed) — the door page must show
      // that, not "unknown code" and never the offline queue.
      const status = result.error === "NOT_CONFIRMED" ? 409 : 404;
      // Unified shape (v2.7 contract): { error, code }. "CONFLICT" is
      // in the result type but never produced by checkIn — it maps to
      // NOT_FOUND here, the same 404 the legacy shape answered with.
      const code = result.error === "NOT_CONFIRMED" ? "NOT_CONFIRMED" : "NOT_FOUND";
      return errorResponse(result.message, status, code);
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
