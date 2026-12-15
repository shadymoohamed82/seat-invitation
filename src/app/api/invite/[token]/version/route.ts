import { NextRequest } from "next/server";
import { getGuestByToken } from "@/features/guests";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { eventVersionWithRequests, getDeletedEventByToken } from "@/features/events";
import { enforceRateLimit, errorResponse, eventDeletedResponse, handleError, json } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";
import { tokenSchema } from "@/lib/sanitize";

/** Change fingerprint for one guest's invite view — see the events version route.
 * v2.8 Wave 2: `requestsVersion` rides alongside — a denial changes
 * no seat (so the hall COUNTs do not move), but it moves this fingerprint,
 * so the waiting guest's poller re-fetches within one 3s cycle.
 * S-17: it also folds into `version` itself now (see eventVersion),
 * so the host dashboard learns request decisions off its one tick too;
 * it still rides alongside here so the guest poller can tell a request
 * decision apart from a hall change. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "read", `invite-version:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  try {
    const parsed = tokenSchema.safeParse(token);
    if (!parsed.success) return errorResponse("Invalid invitation link", 400);
    const guest = await getGuestByToken(token);
    if (!guest) {
      // v2.4 (item 5): the poller gets the same 410 as the invite
      // load — the page shows the deleted screen instead of polling
      // a dead link forever.
      const tombstone = await getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Invitation not found", 404);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    // Slice H: one aggregate statement for both fingerprints —
    // this is the 3 s poll every open invitation makes.
    const fp = await eventVersionWithRequests(guest.eventId);
    return json({ version: fp.version, guestStatus: guest.status, requestsVersion: fp.requestsVersion });
  } catch (err) {
    return handleError(err);
  }
}
