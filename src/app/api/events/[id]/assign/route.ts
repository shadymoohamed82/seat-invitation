import { NextRequest } from "next/server";
import { z } from "zod";
import { assignSeatToGuest, unassignSeat } from "@/lib/booking";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { isHostRequest } from "@/lib/host-auth";
import { idSchema } from "@/lib/sanitize";

const assignSchema = z.object({
  guestId: idSchema,
  seatId: idSchema,
});

const unassignSchema = z.object({
  seatId: idSchema,
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "booking", `assign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, assignSchema);
  if (!body.ok) return body.response;
  // Assigning a seat for a guest is a host action.
  if (!await isHostRequest(req, id)) {
    return errorResponse(
      "Assigning seats needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    await assignSeatToGuest(id, body.data.guestId, body.data.seatId);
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
  const limited = await checkRateLimit(req, "booking", `unassign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, unassignSchema);
  if (!body.ok) return body.response;
  if (!await isHostRequest(req, id)) {
    return errorResponse(
      "Removing a seat assignment needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    await unassignSeat(id, body.data.seatId);
    return json({ unassigned: true });
  } catch (err) {
    return handleError(err);
  }
}
