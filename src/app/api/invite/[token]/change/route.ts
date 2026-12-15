import { NextRequest } from "next/server";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { inviteChangeBodySchema as changeSchema } from "@/lib/shared/api-schemas/invite";
import { changeSeatAndMeal } from "@/features/seating";
import { getGuestByToken } from "@/features/guests";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";


/**
 * POST /api/invite/[token]/change — a confirmed guest changes their
 * seat and/or meal before the numbers deadline. After the deadline
 * the service refuses with FROZEN and a reason pointing at the host.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await enforceRateLimit(req, "booking", `change:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const body = await parseBody(req, changeSchema);
  if (!body.ok) return body.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;
    const event = await getEvent(guest.eventId);
    if (!event) return errorResponse("Event not found", 404);
    if (body.data.meal !== null && !event.mealOptions.includes(body.data.meal)) {
      return errorResponse(
        "That meal is not on this event's menu — please choose one of the listed meals.",
        400,
      );
    }
    const result = await changeSeatAndMeal(guest.id, body.data.seatIds ?? [], body.data.meal);
    return json(result);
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
