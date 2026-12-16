import { NextRequest } from "next/server";
import { getEvent, getDeletedEvent, publicEvent } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { getVenue } from "@/features/seating";
import { enforceRateLimit, errorResponse, eventDeletedResponse, handleError, json } from "@/lib/api";
import { sectionsForPublic } from "@/lib/shared/hall-sections";

/** Public event info for the general link — no guest data, no seats. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `public:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) {
      // v2.4 (item 5): the general-link page loads through here — a
      // deleted event answers 410 so the page can say the host
      // deleted it instead of "this link doesn't work".
      const tombstone = await getDeletedEvent(id);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Event not found", 404);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: id });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: id, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    return json({ event: { ...publicEvent(event), hallSections: sectionsForPublic(event.hallSections) }, venue: await getVenue(event.venueId) });
  } catch (err) {
    return handleError(err);
  }
}
