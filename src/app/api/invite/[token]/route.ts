import { NextRequest } from "next/server";
import { getGuestByToken } from "@/lib/guests";
import { getEvent, listSeats, listTablesWithSeats } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { sweepExpiredHolds } from "@/lib/booking";
import { errorResponse, handleError, json, validateTokenParam } from "@/lib/api";

/** Guest view: event + venue + hall + the guest's own state. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = getGuestByToken(token);
    if (!guest || !guest.token) return errorResponse("Invitation not found", 404);
    const event = getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    sweepExpiredHolds(event.id);
    return json({
      guest,
      event,
      venue: getVenue(event.venueId),
      tables: listTablesWithSeats(event.id),
      seats: listSeats(event.id),
    });
  } catch (err) {
    return handleError(err);
  }
}
