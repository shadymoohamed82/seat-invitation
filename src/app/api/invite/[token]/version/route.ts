import { NextRequest } from "next/server";
import { getGuestByToken } from "@/lib/guests";
import { eventVersion, getDeletedEventByToken } from "@/lib/events";
import { requestsVersion } from "@/lib/hold-requests";
import { checkRateLimit, errorResponse, eventDeletedResponse, handleError, json } from "@/lib/api";
import { tokenSchema } from "@/lib/sanitize";

/** Change fingerprint for one guest's invite view — see the events version route.
 * v2.8 Wave 2: `requestsVersion` rides alongside — a denial changes
 * no seat (so `version` does not move), but it moves this fingerprint,
 * so the waiting guest's poller re-fetches within one 3s cycle. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await checkRateLimit(req, "read", `invite-version:${token}`);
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
    return json({ version: await eventVersion(guest.eventId), guestStatus: guest.status, requestsVersion: await requestsVersion(guest.eventId) });
  } catch (err) {
    return handleError(err);
  }
}
