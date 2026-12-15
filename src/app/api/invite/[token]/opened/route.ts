import { NextRequest } from "next/server";
import { getGuestByToken, recordLinkOpened } from "@/features/guests";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

/**
 * HN1 link-opened beacon: the invite page pings once per mount so the
 * host sees "link opened" (never "read") in the send queue. Token is
 * the credential, exactly like every invite route. Sample guests and
 * unknown tokens record nothing. This endpoint sends nothing, ever.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "read", `invite-opened:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    if (!guest.isSample) await recordLinkOpened(guest.id);
    return json({ opened: true });
  } catch (err) { return handleError(err); }
}
export async function GET() { return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED"); }
