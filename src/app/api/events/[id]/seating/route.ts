import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { assignSeatToGuest, swapGuestSeats, suggestSeating, unassignSeat } from "@/features/seating";
import { getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `seating:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // Seating suggestions name real guests — host only.
    const auth = await authorizeEvent(req, id, "view", { forbiddenMessage: "Seating suggestions need the host link — open the dashboard from your host link and try again." });
    if (!auth.ok) return auth.response;
    return json({ suggestions: await suggestSeating(id) });
  } catch (err) {
    return handleError(err);
  }
}

const swapSchema = z.object({
  guestAId: idSchema,
  guestBId: idSchema,
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `swap:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, swapSchema);
  if (!body.ok) return body.response;
  // Swapping two guests' seats is a host action.
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Swapping seats needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    await swapGuestSeats(id, body.data.guestAId, body.data.guestBId);
    return json({ swapped: true });
  } catch (err) {
    return handleError(err);
  }
}
