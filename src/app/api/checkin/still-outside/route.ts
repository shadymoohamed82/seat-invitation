import { NextRequest } from "next/server";
import { stillOutside } from "@/features/checkin";
import { doorPinMatches, getEvent } from "@/features/events";
import { gateAccess } from "@/features/access";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/checkin/still-outside?event=<id>[&pin=...] — the door's
 * "who is still outside" list (name + table + status), from the same
 * data the dashboard has. Read-only. When the event has a door PIN,
 * the PIN is required — the list names real guests, so it is not
 * public without the door's own credential. No PIN set = open to the
 * door team, exactly like the check-in page itself.
 */
export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("event");
  if (!eventId) {
    return errorResponse("Pick an event first — the door list needs to know which event it is for.", 400);
  }
  const limited = await enforceRateLimit(req, "read", `still-outside:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    if (event.doorPin) {
      const pin = req.nextUrl.searchParams.get("pin") ?? undefined;
      if (!doorPinMatches(event.doorPin, pin)) {
        // S-8 / P2-1: same fail-closed `doorPin` budget as the
        // guest-lookup route (10 wrong PINs/min per event +
        // identity, one shared scope `door-pin:<eventId>`), counted
        // only on failure — see checkin/guests/route.ts for why the
        // correct-PIN 3 s poll never spends it.
        const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${eventId}`);
        if (pinLimited) return pinLimited;
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId });
    if (accessGate) return accessGate;
    return json({ eventName: event.name, ...(await stillOutside(eventId)) });
  } catch (err) {
    return handleError(err);
  }
}
