import { NextRequest } from "next/server";
import { z } from "zod";
import { checkIn, type CheckInEvent } from "@/lib/checkin";
import { checkRateLimit, handleError, json, parseBody } from "@/lib/api";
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
 * with the guest's own entry code server-side, so a double tap cannot
 * double-count (second call returns the original entry time, "Already
 * in"). The entry code never travels to the door device: the door
 * holds the PIN, not the guest's credential.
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
      return json(
        { ok: false, error: "NOT_FOUND", message: "Unknown entry code" },
        404,
      );
    }
    if (event.doorPin && !doorPinMatches(event.doorPin, data.pin)) {
      return json(
        { ok: false, error: "WRONG_PIN", message: "Wrong door PIN" },
        403,
      );
    }
    if (eventState(event) === "finished") {
      return json(
        {
          ok: false,
          error: "EVENT_FINISHED",
          message: "This event is finished — check-in is closed.",
        },
        409,
      );
    }
    const guest = await getGuestById(data.guestId);
    if (!guest || guest.eventId !== data.eventId || !guest.entryCode) {
      return json(
        { ok: false, error: "NOT_FOUND", message: "Unknown entry code" },
        404,
      );
    }
    const scan: CheckInEvent = {
      operationId: data.operationId,
      code: guest.entryCode,
      scannedAt: data.scannedAt,
      deviceLabel: data.deviceLabel ?? "door",
      eventId: data.eventId,
      ...(data.pin ? { pin: data.pin } : {}),
    };
    const result = await checkIn(scan);
    if (!result.ok) {
      const status = result.error === "NOT_CONFIRMED" ? 409 : 404;
      return json(
        { ok: false, error: result.error, message: result.message },
        status,
      );
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
