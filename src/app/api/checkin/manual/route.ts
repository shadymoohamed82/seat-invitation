import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { checkIn, type CheckInEvent } from "@/lib/checkin";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/features/events";
import { gateAccess } from "@/features/access";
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
const manualSchema = z.object({
  operationId: idSchema,
  eventId: idSchema,
  guestId: idSchema,
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  deviceLabel: z.string().max(80).optional(),
  pin: z.string().max(20).optional(),
  /**
   * Full-team round, Phase 2, door mode — design §4 step 5: the
   * door could not verify this guest alone and called the host, who
   * confirmed them by phone. Recorded as method
   * 'manual-host-confirmed' (not 'manual-name'), so the host sees
   * afterwards exactly which entries were their call. False /
   * absent = the door verified the guest themselves ('manual-name').
   * This flag is a record of what happened, not a bypass: the same
   * booking + finished-event guards apply either way.
   */
  hostConfirmed: z.boolean().optional(),
});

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
  const limited = await enforceRateLimit(req, "checkinGlobal", "checkin");
  if (limited) return limited;
  const eventLimited = await enforceRateLimit(req, "checkin", `event:${data.eventId}`);
  if (eventLimited) return eventLimited;
  try {
    const event = await getEvent(data.eventId);
    if (!event) {
      return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    }
    if (event.doorPin && !doorPinMatches(event.doorPin, data.pin)) {
      // X5 PIN-oracle condition, same as the scan route: this route
      // also checks the PIN before any guest lookup, so a failed PIN
      // spends the shared S-8 `doorPin` budget (10/min, same scope
      // `door-pin:<eventId>`). Only failures spend it.
      const pinLimited = await enforceRateLimit(req, "doorPin", `door-pin:${data.eventId}`);
      if (pinLimited) return pinLimited;
      return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
    }
    if (eventState(event) === "finished") {
      return errorResponse(ERROR_CODES.EVENT_FINISHED.message, 409, "EVENT_FINISHED");
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: data.eventId });
    if (accessGate) return accessGate;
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
    };
    const result = await checkIn(scan);
    if (!result.ok) {
      // Unified shape (v2.7 contract): { error, code } — same mapping
      // as the single-scan route. C#10: NOT_APPROVED is a 409 with
      // its own code, like NOT_CONFIRMED — the door shows "waiting
      // for host approval", never "unknown code".
      const status =
        result.error === "NOT_CONFIRMED" || result.error === "NOT_APPROVED" ? 409 : 404;
      const code =
        result.error === "NOT_CONFIRMED"
          ? "NOT_CONFIRMED"
          : result.error === "NOT_APPROVED"
            ? "NOT_APPROVED"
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
