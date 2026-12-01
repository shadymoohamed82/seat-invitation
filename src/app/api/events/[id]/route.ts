import { NextRequest } from "next/server";
import { z } from "zod";
import { getEvent, listSeats, listTablesWithSeats, updateEventSettings, eventStats } from "@/lib/events";
import { listGuests } from "@/lib/guests";
import { getVenue } from "@/lib/venues";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { sweepExpiredHolds } from "@/lib/booking";
import { mealOptionSchema } from "@/lib/sanitize";

const settingsSchema = z.object({
  linkMode: z.enum(["private", "general"]).optional(),
  generalOpen: z.boolean().optional(),
  seatCap: z.number().int().min(0).max(1000).nullable().optional(),
  mealOptions: z.array(mealOptionSchema).min(1).max(8).optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const event = getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    sweepExpiredHolds(id);
    const venue = getVenue(event.venueId);
    return json({
      event,
      venue,
      tables: listTablesWithSeats(id),
      seats: listSeats(id),
      stats: eventStats(id),
      guests: listGuests(id),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `event:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, settingsSchema);
  if (!body.ok) return body.response;
  try {
    const event = updateEventSettings(id, body.data);
    return json({ event });
  } catch (err) {
    return handleError(err);
  }
}
