import { NextRequest } from "next/server";
import { getGuestByToken } from "@/lib/guests";
import { eventVersion } from "@/lib/events";
import { errorResponse, handleError, json } from "@/lib/api";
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
    if (!guest) return errorResponse("Invitation not found", 404);
    return json({ version: eventVersion(guest.eventId), guestStatus: guest.status });
  } catch (err) {
    return handleError(err);
  }
}
