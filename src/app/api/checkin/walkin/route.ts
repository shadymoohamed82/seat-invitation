import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { recordWalkIn } from "@/features/door-rush";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/features/events";
import { gateAccess } from "@/features/access";
import { eventState } from "@/lib/types";

/**
 * POST /api/checkin/walkin — the walk-in lane (Wave 4 Slice 4).
 * Door team records a person who is not on the list: name + party
 * size. The host's walkinPolicy decides: 'host-decides' (default)
 * records them pending for the exception inbox, counted nowhere;
 * 'door-admits' admits + counts immediately (never overfilling a
 * full seated hall — that waits for the host); 'closed' refuses
 * plainly and records nothing. Same guards as manual check-in:
 * two-tier rate limit, PIN, finished event, access gate. The
 * operation id makes an offline replay idempotent.
 */
const walkinSchema = z.object({
  operationId: idSchema,
  eventId: idSchema,
  name: z.string().trim().min(1).max(120),
  partySize: z.number().int().min(1).max(20),
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  pin: z.string().max(20).optional(),
});

export async function POST(req: NextRequest) {
  const body = await parseBody(req, walkinSchema);
  if (!body.ok) return body.response;
  const data = body.data;
  const limited = await enforceRateLimit(req, "checkinGlobal", "checkin");
  if (limited) return limited;
  const eventLimited = await enforceRateLimit(req, "checkin", `event:${data.eventId}`);
  if (eventLimited) return eventLimited;
  try {
    const event = await getEvent(data.eventId);
    if (!event) return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    if (event.doorPin && !doorPinMatches(event.doorPin, data.pin)) {
      const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${data.eventId}`);
      if (pinLimited) return pinLimited;
      return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
    }
    if (eventState(event) === "finished") {
      return errorResponse(ERROR_CODES.EVENT_FINISHED.message, 409, "EVENT_FINISHED");
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: data.eventId });
    if (accessGate) return accessGate;
    return json(await recordWalkIn(data.eventId, data));
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
