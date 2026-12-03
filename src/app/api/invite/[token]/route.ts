import { NextRequest } from "next/server";
import { getGuestByToken, getDeletedGuestByToken } from "@/lib/guests";
import { getEvent, getDeletedEventByToken, listSeats, listTablesWithSeats, publicEvent } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { sweepExpiredHolds } from "@/lib/booking";
import { listHoldRequests, listHoldRequestsForGuest, sweepDeadlineRequests } from "@/lib/hold-requests";
import { checkRateLimit, errorResponse, eventDeletedResponse, guestRemovedResponse, handleError, json, validateTokenParam } from "@/lib/api";

/** Guest view: event + venue + hall + the guest's own state. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await checkRateLimit(req, "read", `invite:${token}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest || !guest.token) {
      // v2.4 (item 5): the host deleted the event — say so plainly
      // (410 + the event name) instead of a generic 404.
      const tombstone = await getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      // v2.5 (B): the host removed THIS guest — their link says so
      // (410), not "Something went wrong".
      const removed = await getDeletedGuestByToken(token);
      if (removed) return guestRemovedResponse(removed.eventName, removed.guestName);
      return errorResponse("Invitation not found", 404);
    }
    const event = await getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    await sweepExpiredHolds(event.id);
    // v2.8 Wave 2 (§c.2): requests still pending at the numbers
    // deadline are auto-declined here too, so a waiting guest learns
    // it on the next poll instead of waiting forever.
    await sweepDeadlineRequests(event.id);
    // v2.8 Wave 2 (§c.3): the requested seat is SOFT-HELD while it
    // waits — the map shows it as held (the existing held state, same
    // wording), so nobody else taps it. The seat row itself stays
    // FREE in the database (the request is the hold); this overlay is
    // presentation-only, in the guest view. heldByGuestId stays null
    // so the waiting guest's own "my held seats" count never mistakes
    // a soft hold for a real 5-minute hold.
    const seats = await listSeats(event.id);
    if (event.pickMode === "approval") {
      const softHeld = new Set(
        (await listHoldRequests(event.id, "pending")).map((r) => r.seatId),
      );
      for (const seat of seats) {
        if (seat.status === "FREE" && softHeld.has(seat.id)) {
          seat.status = "HELD";
        }
      }
    }
    return json({
      guest,
      event: publicEvent(event),
      venue: await getVenue(event.venueId),
      tables: await listTablesWithSeats(event.id),
      seats,
      // This guest's own seat requests only — pending + latest
      // decided — never another guest's. The waiting screen and the
      // denial copy read from this; the poller watches the requests
      // fingerprint (version route) to know when to re-fetch it.
      holdRequests: await listHoldRequestsForGuest(event.id, guest.id),
    });
  } catch (err) {
    return handleError(err);
  }
}
