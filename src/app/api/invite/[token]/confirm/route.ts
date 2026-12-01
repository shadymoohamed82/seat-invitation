import { NextRequest } from "next/server";
import { z } from "zod";
import { confirmBooking } from "@/lib/booking";
import { getGuestByToken } from "@/lib/guests";
import { checkRateLimit, errorResponse, handleError, json, parseBody, validateTokenParam } from "@/lib/api";
import { getEvent } from "@/lib/events";
import { mealOptionSchema, noteSchema } from "@/lib/sanitize";

const confirmSchema = z.object({
  meal: mealOptionSchema.nullable(),
  note: noteSchema.nullable().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = checkRateLimit(req, "booking", `confirm:${token}`);
  if (limited) return limited;
  const body = await parseBody(req, confirmSchema);
  if (!body.ok) return body.response;
  try {
    const guest = getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    // The meal must be one of THIS event's options — an arbitrary meal
    // string is rejected, not stored. (The host defines the menu.)
    const event = getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    if (body.data.meal !== null && !event.mealOptions.includes(body.data.meal)) {
      return errorResponse(
        "That meal is not on this event's menu — please choose one of the listed meals.",
        400,
      );
    }
    const result = confirmBooking(
      guest.id,
      body.data.meal,
      body.data.note ?? null,
    );
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}
