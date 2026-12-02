import { NextRequest } from "next/server";
import { getGuestByToken } from "@/lib/guests";
import { eventVersion, getDeletedEventByToken } from "@/lib/events";
import { errorResponse, eventDeletedResponse, handleError, json } from "@/lib/api";
import { tokenSchema } from "@/lib/sanitize";

/** Change fingerprint for one guest's invite view — see the events version route. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  try {
    const parsed = tokenSchema.safeParse(token);
    if (!parsed.success) return errorResponse("Invalid invitation link", 400);
    const guest = getGuestByToken(token);
    if (!guest) {
      // v2.4 (item 5): the poller gets the same 410 as the invite
      // load — the page shows the deleted screen instead of polling
      // a dead link forever.
      const tombstone = getDeletedEventByToken(token);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Invitation not found", 404);
    }
    return json({ version: eventVersion(guest.eventId), guestStatus: guest.status });
  } catch (err) {
    return handleError(err);
  }
}
