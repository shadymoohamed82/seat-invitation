import { NextRequest } from "next/server";
import { z } from "zod";
import { syncCheckIns } from "@/lib/checkin";
import { checkRateLimit, handleError, json, parseBody } from "@/lib/api";
import { entryCodeSchema, idSchema, isRealDateTime } from "@/lib/sanitize";
import { doorPinMatches, getEvent } from "@/lib/events";

const syncSchema = z.object({
  events: z
    .array(
      z.object({
        operationId: idSchema,
        code: entryCodeSchema,
        scannedAt: z.string().refine(isRealDateTime, {
          message: "scannedAt must be a valid date-time",
        }),
        deviceLabel: z.string().max(80).optional(),
        // The outbox carries the event scope with the scan (v1.4) —
        // a queued scan from one event's door stays scoped to it.
        eventId: idSchema.optional(),
        // v2.5 (B): the door PIN rides with the queued scan.
        pin: z.string().max(20).optional(),
      }),
    )
    .min(1)
    .max(200),
});

export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "checkin", "checkin-sync");
  if (limited) return limited;
  const body = await parseBody(req, syncSchema);
  if (!body.ok) return body.response;
  try {
    // Door PIN (v2.5, B): same check as the single-scan route — a
    // queued scan for a PIN-protected event without the right PIN is
    // rejected outright, never checked in.
    for (const e of body.data.events) {
      if (e.eventId) {
        const event = await getEvent(e.eventId);
        if (event?.doorPin && !doorPinMatches(event.doorPin, e.pin)) {
          return json(
            { ok: false, error: "WRONG_PIN", message: "Wrong door PIN" },
            403,
          );
        }
      }
    }
    const result = await syncCheckIns(body.data.events);
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
