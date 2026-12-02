import { NextRequest } from "next/server";
import { getGuestByToken, getDeletedGuestByToken } from "@/lib/guests";
import { getEvent, getDeletedEventByToken, listSeats, listTablesWithSeats, publicEvent } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { sweepExpiredHolds } from "@/lib/booking";
import { errorResponse, eventDeletedResponse, guestRemovedResponse, handleError, json, validateTokenParam } from "@/lib/api";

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
    if (!guest || !guest.token) {
      // v2.4 (item 5): the host deleted the event — say so plainly
      // (410 + the event name) instead of a generic 404.
      const tombstone = getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      // v2.5 (B): the host removed THIS guest — their link says so
      // (410), not "Something went wrong".
      const removed = getDeletedGuestByToken(token);
      if (removed) return guestRemovedResponse(removed.eventName, removed.guestName);
      return errorResponse("Invitation not found", 404);
    }
    const event = getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    sweepExpiredHolds(event.id);
    return json({
      guest,
      event: publicEvent(event),
      venue: getVenue(event.venueId),
      tables: listTablesWithSeats(event.id),
      seats: listSeats(event.id),
    });
  } catch (err) {
    return handleError(err);
  }
}
