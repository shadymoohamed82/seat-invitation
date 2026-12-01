import { NextRequest } from "next/server";
import { getEvent } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { errorResponse, handleError, json } from "@/lib/api";

/** Public event info for the general link — no guest data, no seats. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const event = getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    return json({ event, venue: getVenue(event.venueId) });
  } catch (err) {
    return handleError(err);
  }
}
