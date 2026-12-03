import { NextRequest } from "next/server";
import { z } from "zod";
import { assignSeatToGuest, swapGuestSeats, suggestSeating, unassignSeat } from "@/lib/booking";
import { getEvent } from "@/lib/events";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { isHostRequest } from "@/lib/host-auth";
import { idSchema } from "@/lib/sanitize";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `seating:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    // Seating suggestions name real guests — host only.
    if (!await isHostRequest(req, id)) {
      return errorResponse(
        "Seating suggestions need the host link — open the dashboard from your host link and try again.",
        403,
      );
    }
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
  const limited = await checkRateLimit(req, "import", `swap:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, swapSchema);
  if (!body.ok) return body.response;
  // Swapping two guests' seats is a host action.
  if (!await isHostRequest(req, id)) {
    return errorResponse(
      "Swapping seats needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    await swapGuestSeats(id, body.data.guestAId, body.data.guestBId);
    return json({ swapped: true });
  } catch (err) {
    return handleError(err);
  }
}
