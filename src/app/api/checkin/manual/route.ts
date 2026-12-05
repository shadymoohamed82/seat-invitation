import { NextRequest } from "next/server";
import { z } from "zod";
import { checkIn, type CheckInEvent } from "@/lib/checkin";
import { checkRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/lib/events";
import { getGuestById } from "@/lib/guests";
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
 * Guards, in order: rate limit, PIN (403 WRONG_PIN, per event),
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
  const limited = await checkRateLimit(req, "checkin", "checkin");
  if (limited) return limited;
  const body = await parseBody(req, manualSchema);
  if (!body.ok) return body.response;
  try {
    const data = body.data;
    const event = await getEvent(data.eventId);
    if (!event) {
      return errorResponse("Unknown entry code", 404, "NOT_FOUND");
    }
    if (event.doorPin && !doorPinMatches(event.doorPin, data.pin)) {
      return errorResponse(ERROR_CODES.WRONG_PIN.message, 403, "WRONG_PIN");
    }
    if (eventState(event) === "finished") {
      return errorResponse(ERROR_CODES.EVENT_FINISHED.message, 409, "EVENT_FINISHED");
    }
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
      // as the single-scan route.
      const status = result.error === "NOT_CONFIRMED" ? 409 : 404;
      const code = result.error === "NOT_CONFIRMED" ? "NOT_CONFIRMED" : "NOT_FOUND";
      return errorResponse(result.message, status, code);
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
