import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getGuestByToken } from "@/features/guests";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { getEvent, getDeletedEventByToken } from "@/features/events";
import { getVenue } from "@/features/seating";
import { buildIcs } from "@/lib/calendar";
import { LANG_COOKIE, getDict, parseLang } from "@/lib/i18n";
import { enforceRateLimit, errorResponse, eventDeletedResponse, handleError, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

/** Download the .ics calendar file for a confirmed guest. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "read", `ics:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) {
      // v2.4 (item 5): the .ics for a deleted event's guest says the
      // event was deleted (410), like the invitation itself.
      const tombstone = await getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Invitation not found", 404);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    const event = await getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    const venue = await getVenue(event.venueId);
    const seats = `${event.name}`;
    // The file is in the GUEST's language (v1.4): the browser sends
    // the language cookie the invitation itself set.
    const cookieStore = await cookies();
    const lang = parseLang(cookieStore.get(LANG_COOKIE)?.value);
    const ics = buildIcs(event, venue, guest, seats, lang, getDict(lang));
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
