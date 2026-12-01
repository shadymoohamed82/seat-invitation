import { NextRequest } from "next/server";
import { z } from "zod";
import {
  approveGuest,
  getGuestById,
  markReminderSent,
  regenerateToken,
  removeGuest,
} from "@/lib/guests";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { isHostRequest } from "@/lib/host-auth";
import { idSchema } from "@/lib/sanitize";

const actionSchema = z.object({
  action: z.enum(["approve", "remove", "remind", "regenerate-token"]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; guestId: string }> },
) {
  const { id, guestId } = await params;
  if (!idSchema.safeParse(guestId).success) {
    return errorResponse("Invalid guest", 400);
  }
  const limited = checkRateLimit(req, "import", `guest:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, actionSchema);
  if (!body.ok) return body.response;
  // Approving, removing, reminding or regenerating a guest link is a
  // host action: no valid host secret, no action.
  if (!isHostRequest(req, id)) {
    return errorResponse(
      "This needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    const guest = getGuestById(guestId);
    if (!guest || guest.eventId !== id) {
      return errorResponse("Guest not found", 404);
    }
    switch (body.data.action) {
      case "approve":
        return json({ guest: approveGuest(guestId) });
      case "remove":
        removeGuest(guestId);
        return json({ removed: true });
      case "remind":
        markReminderSent(guestId);
        return json({ reminded: true });
      case "regenerate-token":
        return json({ guest: regenerateToken(guestId) });
    }
  } catch (err) {
    return handleError(err);
  }
}
