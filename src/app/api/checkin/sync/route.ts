import { NextRequest } from "next/server";
import { z } from "zod";
import { syncCheckIns } from "@/lib/checkin";
import { checkRateLimit, handleError, json, parseBody } from "@/lib/api";
import { entryCodeSchema, idSchema, isRealDateTime } from "@/lib/sanitize";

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
      }),
    )
    .min(1)
    .max(200),
});

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "checkin", "checkin-sync");
  if (limited) return limited;
  const body = await parseBody(req, syncSchema);
  if (!body.ok) return body.response;
  try {
    const result = syncCheckIns(body.data.events);
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
