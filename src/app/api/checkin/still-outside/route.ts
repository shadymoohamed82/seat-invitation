import { NextRequest } from "next/server";
import { stillOutside } from "@/features/checkin";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json } from "@/lib/api";
import { enforceDoorReadRateLimit, requireDoorCredential } from "@/lib/door-credential";

/**
 * GET /api/checkin/still-outside?event=<id> — the door's
 * (door credential + PIN in x-door-credential / x-door-pin headers)
 * "who is still outside" list (name + table + status), from the same
 * data the dashboard has. Read-only. Security A: the door
 * credential is mandatory, PIN or no PIN — the list names real
 * guests and the event id is public-link visible. A set PIN is an
 * additional factor. (Demo door exempt: public sample data.)
 */
export async function GET(req: NextRequest) {
  const eventId = req.nextUrl.searchParams.get("event");
  if (!eventId) {
    return errorResponse("Pick an event first — the door list needs to know which event it is for.", 400);
  }
  const limited = await enforceDoorReadRateLimit(req, eventId, `still-outside:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    // Security A: door credential mandatory, PIN or no PIN — the
    // event id (public-link visible) is not a credential.
    const credGate = await requireDoorCredential(req, eventId);
    if (credGate) return credGate;
    if (event.doorPin) {
      // Header only: a PIN in the URL lands in logs/history/
      // referers. The door client sends x-door-pin; ?pin= is
      // ignored and counts exactly like a missing PIN.
      const pin = req.headers.get("x-door-pin") ?? undefined;
      if (!(await verifyDoorPin(event.doorPin, pin))) {
        // S-8 / P2-1: same fail-closed `doorPin` budget as the
        // guest-lookup route (10 wrong PINs/min per event +
        // identity, one shared scope `door-pin:<eventId>`), counted
        // only on failure — see checkin/guests/route.ts for why the
        // correct-PIN 3 s poll never spends it.
        const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${eventId}`);
        if (pinLimited) return pinLimited;
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
      await upgradeDoorPinIfLegacy(eventId, event.doorPin, pin);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: eventId, action: "door" });
    if (lifetimeGate) return lifetimeGate;
    return json({ eventName: event.name, ...(await stillOutside(eventId)) });
  } catch (err) {
    return handleError(err);
  }
}
