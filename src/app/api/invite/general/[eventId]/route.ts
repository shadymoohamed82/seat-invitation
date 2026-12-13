import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { registerGeneralGuest } from "@/features/guests";
import { gateAccess } from "@/features/access";
import { getEvent, getDeletedEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, eventDeletedResponse, handleError, json, parseBody } from "@/lib/api";
import { nameSchema } from "@/lib/sanitize";

const registerSchema = z.object({ name: nameSchema });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const { eventId } = await params;
  const limited = await enforceRateLimit(req, "import", `general:${eventId}`);
  if (limited) return limited;
  const body = await parseBody(req, registerSchema);
  if (!body.ok) return body.response;
  try {
    const event = await getEvent(eventId);
    if (!event) {
      // v2.4 (item 5): the general link carries the event id in the
      // URL, so the tombstone is looked up by event id — a guest
      // opening a spreading link to a deleted event hears that the
      // host deleted it, not "Event not found".
      const tombstone = await getDeletedEvent(eventId);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Event not found", 404);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId });
    if (accessGate) return accessGate;
    const guest = await registerGeneralGuest(eventId, body.data.name);
    return json({ guest, token: guest.token }, 201);
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
