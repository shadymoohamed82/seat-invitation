import { NextRequest } from "next/server";
import { checkinWalkinBodySchema as walkinSchema } from "@/lib/shared/api-schemas/checkin";
import { recordWalkIn, OperationConflictError } from "@/features/door-rush";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceCheckinRateLimit, requireDoorCredential } from "@/lib/door-credential";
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
export async function POST(req: NextRequest) {
  const body = await parseBody(req, walkinSchema);
  if (!body.ok) return body.response;
  const data = body.data;
  // Perf slice: verified door credential -> raised door tiers;
  // otherwise the anonymous 60/120 guard (requireDoorCredential
  // below still refuses the unauthenticated outright).
  const limited = await enforceCheckinRateLimit(req, data.eventId, data.doorCredential);
  if (limited) return limited;
  try {
    const event = await getEvent(data.eventId);
    if (!event) return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    const credGate = await requireDoorCredential(req, data.eventId, data.doorCredential);
    if (credGate) return credGate;
    if (event.doorPin && !(await verifyDoorPin(event.doorPin, data.pin))) {
      const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${data.eventId}`);
      if (pinLimited) return pinLimited;
      return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
    }
    if (event.doorPin) await upgradeDoorPinIfLegacy(data.eventId, event.doorPin, data.pin);
    if (eventState(event) === "finished") {
      return errorResponse(ERROR_CODES.EVENT_FINISHED.message, 409, "EVENT_FINISHED");
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: data.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: data.eventId, action: "door" });
    if (lifetimeGate) return lifetimeGate;
    return json(await recordWalkIn(data.eventId, data));
  } catch (err) {
    if (err instanceof OperationConflictError) {
      return errorResponse(err.message, 409, "CONFLICT");
    }
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
