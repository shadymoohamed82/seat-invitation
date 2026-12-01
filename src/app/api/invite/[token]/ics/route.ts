import { NextRequest } from "next/server";
import { z } from "zod";
import { getGuestByToken } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { getVenue } from "@/lib/venues";
import { buildIcs } from "@/lib/calendar";
import { errorResponse, handleError, validateTokenParam } from "@/lib/api";

/** Download the .ics calendar file for a confirmed guest. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const event = getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    const venue = getVenue(event.venueId);
    const seats = `${event.name}`;
    const ics = buildIcs(event, venue, guest, seats);
    return new Response(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="invitation.ics"`,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
