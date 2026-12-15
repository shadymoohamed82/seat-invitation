import { NextRequest } from "next/server";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { declineInvitation } from "@/features/seating";
import { getGuestByToken } from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await enforceRateLimit(req, "booking", `decline:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;
    await declineInvitation(guest.id);
    return json({ declined: true });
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
