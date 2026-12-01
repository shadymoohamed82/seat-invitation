import { NextRequest } from "next/server";
import { z } from "zod";
import { checkIn, syncCheckIns, type CheckInEvent } from "@/lib/checkin";
import { checkRateLimit, handleError, json, parseBody } from "@/lib/api";
import { entryCodeSchema, idSchema, isRealDateTime } from "@/lib/sanitize";

const eventSchema = z.object({
  operationId: idSchema,
  // Entry codes look like ML-7K2Q-48. Anything else is rejected before
  // it reaches the database — a mistyped or hostile code never queries.
  code: entryCodeSchema,
  scannedAt: z.string().refine(isRealDateTime, {
    message: "scannedAt must be a valid date-time",
  }),
  deviceLabel: z.string().max(80).optional(),
  // Optional event scope (v1.4, safe alternative to host-gating):
  // a scoped scan only works for that event's codes.
  eventId: idSchema.optional(),
});

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "checkin", "checkin");
  if (limited) return limited;
  const body = await parseBody(req, eventSchema);
  if (!body.ok) return body.response;
  try {
    const result = checkIn(body.data as CheckInEvent);
    if (!result.ok) {
      return json({ ok: false, error: result.error, message: result.message }, 404);
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
