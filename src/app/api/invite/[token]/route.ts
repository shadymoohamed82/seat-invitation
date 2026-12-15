import { NextRequest } from "next/server";
import { getGuestByToken, loadInvitePayload } from "@/features/guests";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceRateLimit, errorResponse, eventDeletedResponse, guestRemovedResponse, handleError, json, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

/** Guest view: event + venue + hall + the guest's own state. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "read", `invite:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    // Access slice 1: a draft's guest link is inert — no event
    // details leave until the host publishes (flag-gated; off =
    // exactly as today). Tombstones (guest row gone) fall through
    // to the payload's deleted/removed answers below.
    const guest = await getGuestByToken(token);
    if (guest) {
      const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
      if (accessGate) return accessGate;
      const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_view" });
      if (lifetimeGate) return lifetimeGate;
    }
    // S-22: the payload assembly lives in features/guests/invite-payload (shared
    // with the hold/confirm actions, which attach it to their
    // responses so the client skips the follow-up GET). Behaviour
    // here is unchanged.
    const result = await loadInvitePayload(token);
    if (result.kind === "deleted") return eventDeletedResponse(result.eventName);
    if (result.kind === "removed") {
      return guestRemovedResponse(result.eventName, result.guestName);
    }
    if (result.kind === "not-found") return errorResponse("Invitation not found", 404);
    return json(result.payload);
  } catch (err) {
    return handleError(err);
  }
}
