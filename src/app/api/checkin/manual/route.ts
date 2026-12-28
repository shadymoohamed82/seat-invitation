import { NextRequest } from "next/server";
import { manualCheckinBodySchema as manualSchema } from "@/lib/shared/api-schemas/checkin";
import { checkIn, type CheckInEvent } from "@/features/checkin";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceCheckinRateLimit, requireDoorCredential } from "@/lib/door-credential";
import { getGuestById } from "@/features/guests";
import { eventState } from "@/lib/types";

/**
 * POST /api/checkin/manual — manual check-in from the door view
 * (v2.8 Wave 2, door tool): the guest whose phone died, checked in by
 * guest id instead of by QR code.
 *
 * Same idempotent endpoint semantics as a scan — it calls checkIn()
 * with the guest id, and the server resolves the guest's own entry
 * code itself, so a double tap cannot double-count (second call
 * returns the original entry time, "Already in"). The entry code
 * never travels to the door device: the door holds the PIN, not the
 * guest's credential. The method is recorded as 'manual-name', or
 * 'manual-host-confirmed' when the host confirmed the guest by phone
 * (design §4 step 5).
 *
 * Guards, in order: body validation, two-tier rate limit (global
 * backstop + per-event tier, X5), PIN (403 WRONG_PIN, per event),
 * finished event (409 EVENT_FINISHED — after the date the door view
 * is read-only history), guest belongs to this event (404, same
 * "unknown" answer as a wrong code — no cross-event leak), no
 * confirmed booking (409 NOT_CONFIRMED, like a scan).
 */

export async function POST(req: NextRequest) {
  // X5 — the SAME two-tier shape as the scan route (condition 5).
  // The review's premise ("manual check-ins go through the same
  // /api/checkin route") is not true of this tree: the door calls
  // this route for manual check-ins, so without this mirror a manual
  // check-in would spend the global bucket only and NEVER the
  // per-event bucket — one manual + one scan in the same minute
  // would not share an event bucket, and a manual-check-in rush on
  // event A could still starve event B through the global backstop.
  // Parse first (bounded), global backstop (`checkinGlobal`, 120/min
  // — X5 follow-up Q1 decision (i)), then the per-event tier
  // (eventId is required here, so the tier always applies) — both
  // before the PIN check and before the guest lookup.
  const body = await parseBody(req, manualSchema);
  if (!body.ok) return body.response;
  const data = body.data;
  // Perf slice: verified door credential -> raised door tiers;
  // otherwise the anonymous 60/120 guard (requireDoorCredential
  // below still refuses the unauthenticated outright).
  const limited = await enforceCheckinRateLimit(req, data.eventId, data.doorCredential);
  if (limited) return limited;
  try {
    const event = await getEvent(data.eventId);
    if (!event) {
      return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    }
    const credGate = await requireDoorCredential(req, data.eventId, data.doorCredential);
    if (credGate) return credGate;
    if (event.doorPin && !(await verifyDoorPin(event.doorPin, data.pin))) {
      // X5 PIN-oracle condition, same as the scan route: this route
      // also checks the PIN before any guest lookup, so a failed PIN
      // spends the shared S-8 `doorPin` budget (10/min, same scope
      // `door-pin:<eventId>`). Only failures spend it.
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
    const guest = await getGuestById(data.guestId);
    if (!guest || guest.eventId !== data.eventId || !guest.entryCode) {
      return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    }
    const scan: CheckInEvent = {
      operationId: data.operationId,
      // Guest-id path (design §5): the server resolves the code
      // itself — the credential never travels to the door device.
      // The method names how the door verified them.
      guestId: guest.id,
      method: data.hostConfirmed ? "manual-host-confirmed" : "manual-name",
      scannedAt: data.scannedAt,
      deviceLabel: data.deviceLabel ?? "door",
      eventId: data.eventId,
      ...(data.pin ? { pin: data.pin } : {}),
      ...(data.sectionId ? { sectionId: data.sectionId } : {}),
    };
    const result = await checkIn(scan);
    if (!result.ok) {
      // Unified shape (v2.7 contract): { error, code } — same mapping
      // as the single-scan route. C#10: NOT_APPROVED is a 409 with
      // its own code, like NOT_CONFIRMED — the door shows "waiting
      // for host approval", never "unknown code".
      const status =
        result.error === "NOT_CONFIRMED" ||
        result.error === "NOT_APPROVED" ||
        result.error === "WRONG_HALL" ||
        result.error === "CONFLICT"
          ? 409
          : 404;
      const code =
        result.error === "NOT_CONFIRMED"
          ? "NOT_CONFIRMED"
          : result.error === "NOT_APPROVED"
            ? "NOT_APPROVED"
            : result.error === "CONFLICT"
              ? "CONFLICT"
              : result.error === "WRONG_HALL"
                ? "WRONG_HALL"
                : "NOT_FOUND";
      return errorResponse(result.message, status, code);
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
