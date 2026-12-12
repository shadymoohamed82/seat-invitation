import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { assignSeatToGuest, unassignSeat } from "@/features/seating";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

const assignSchema = z.object({
  guestId: idSchema,
  seatId: idSchema,
  /** v2.12 (Wave 3, Worker C): only the dashboard's two-tap VIP
   * assign sends true — it is what sets the guest's VIP flag
   * (migration 007). Bulk seating / suggestions send nothing (false). */
  vip: z.boolean().optional(),
});

const unassignSchema = z.object({
  seatId: idSchema,
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "booking", `assign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, assignSchema);
  if (!body.ok) return body.response;
  // Assigning a seat for a guest is a host action.
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Assigning seats needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    await assignSeatToGuest(id, body.data.guestId, body.data.seatId, {
      vip: body.data.vip === true,
    });
    return json({ assigned: true });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "booking", `unassign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, unassignSchema);
  if (!body.ok) return body.response;
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "Removing a seat assignment needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  try {
    await unassignSeat(id, body.data.seatId);
    return json({ unassigned: true });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
