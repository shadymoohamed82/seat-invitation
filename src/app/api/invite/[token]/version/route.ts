import { NextRequest } from "next/server";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { getDeletedEventByToken, inviteVersionByToken } from "@/features/events";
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
    // Maturity B: guest status + event id + both fingerprints in
    // ONE statement (was getGuestByToken SELECT * + fingerprint).
    const fp = await inviteVersionByToken(token);
    if (!fp) {
      // v2.4 (item 5): the poller gets the same 410 as the invite
      // load — the page shows the deleted screen instead of polling
      // a dead link forever.
      const tombstone = await getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Invitation not found", 404);
    }
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: fp.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: fp.eventId, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    return json({ version: fp.version, guestStatus: fp.guestStatus, requestsVersion: fp.requestsVersion });
  } catch (err) {
    return handleError(err);
  }
}
