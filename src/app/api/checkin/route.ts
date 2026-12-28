import { NextRequest } from "next/server";
import { checkinBodySchema as eventSchema } from "@/lib/shared/api-schemas/checkin";
import { checkIn, syncCheckIns, type CheckInEvent } from "@/features/checkin";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { getEvent, upgradeDoorPinIfLegacy, verifyDoorPin } from "@/features/events";
import { getGuestByEntryCode } from "@/features/guests";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceCheckinRateLimit } from "@/lib/door-credential";


export async function POST(req: NextRequest) {
  // X5 — two-tier check-in limiting, same shape as S-9 resend: parse
  // the body FIRST (bounded — the Next.js default body limit applies
  // and parseBody rejects bad JSON), so the scope is known before
  // any bucket is spent. Tier 1 is the global `checkinGlobal`
  // pre-limit (120/min, fail-closed — X5 follow-up Q1 decision (i):
  // raised from 60 so two venues sharing one NAT at realistic pace
  // no longer 429 each other), the abuse backstop it always was.
  // Tier 2, only when the scan names an event, is the per-event
  // tier — the `checkin` preset (60/min, fail-closed), scoped
  // `checkin:event:<eventId>:<identity>`: one event's door rush stops
  // at that event's bucket. Both tiers run before the PIN check and
  // before the entry-code lookup, so the limit still protects both.
  // Unscoped scans (no eventId — old door devices) keep the global
  // bucket ONLY; they are never admitted to a per-event bucket they
  // did not name.
  const body = await parseBody(req, eventSchema);
  if (!body.ok) return body.response;
  const data = body.data as CheckInEvent & { pin?: string };
  // Perf slice: a verified door credential earns the raised door
  // tiers (300/min per event); anonymous/wrong-credential scans
  // keep the 60/120 guessing guard. See enforceCheckinRateLimit.
  const limited = await enforceCheckinRateLimit(req, data.eventId);
  if (limited) return limited;
  try {
    // Door PIN (v2.5, B): only when the scan is scoped to an event
    // whose host set a PIN. An unscoped door device has no event to
    // check a PIN against, exactly as before.
    if (data.eventId) {
      const event = await getEvent(data.eventId);
      if (event?.doorPin && !(await verifyDoorPin(event.doorPin, data.pin))) {
        // X5 PIN-oracle condition: a failed PIN here ALSO spends the
        // S-8 `doorPin` budget (10/min, fail-closed, same scope
        // `door-pin:<eventId>` as the two PIN-gated read endpoints),
        // so all PIN oracles share one budget and a brute-forcer
        // cannot pick the fastest one. Only failures spend it — a
        // correct PIN never touches this bucket, so the door's 3 s
        // rhythm and a real team typing the right PIN are unaffected.
        // A missing PIN counts exactly like a wrong one.
        const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${data.eventId}`);
        if (pinLimited) return pinLimited;
        return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
      }
      if (event?.doorPin) await upgradeDoorPinIfLegacy(data.eventId, event.doorPin, data.pin);
    }
    // Access slice 1: a draft has no door. Scoped scans gate on
    // their event; unscoped scans resolve the entry code's event
    // first. A published night is never re-gated (guest
    // protection), and flag-off this is one lookup at most.
    const gateEventId = data.eventId
      ?? (data.code ? (await getGuestByEntryCode(data.code))?.eventId : undefined);
    if (gateEventId) {
      const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: gateEventId });
      if (accessGate) return accessGate;
      const lifetimeGate = await gateLinkLifetime({ eventId: gateEventId, action: "door" });
      if (lifetimeGate) return lifetimeGate;
    }
    const result = await checkIn(data as CheckInEvent);
    if (!result.ok) {
      // v2.5 (A6): no confirmed booking is a 409 (the code is real,
      // the guest just hasn't confirmed) — the door page must show
      // that, not "unknown code" and never the offline queue. C#10:
      // a guest the host has not approved yet is the same shape —
      // a real code, a refusal with a reason (409 NOT_APPROVED),
      // shown as "waiting for host approval".
      const status =
        result.error === "NOT_CONFIRMED" ||
        result.error === "NOT_APPROVED" ||
        result.error === "WRONG_HALL" ||
        result.error === "CONFLICT"
          ? 409
          : 404;
      // Unified shape (v2.7 contract): { error, code }. CONFLICT
      // (notes round 2) is operation-id reuse with a different
      // payload — a real 409, never the first guest's result.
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
      // REC-4A: a separated-hall refusal carries its decision (and
      // the original entry time when the guest is already inside)
      // so the door shows the right guidance per case instead of
      // one collapsed "other hall" notice. Additive optional fields
      // on the unified { error, code } shape.
      if (result.error === "WRONG_HALL" && result.hallDecision) {
        return json({
          error: result.message,
          code,
          hallDecision: result.hallDecision,
          ...(result.enteredAt ? { enteredAt: result.enteredAt } : {}),
        }, status);
      }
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
