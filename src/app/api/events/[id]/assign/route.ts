import { NextRequest } from "next/server";
import { z } from "zod";
import { assignSeatToGuest, unassignSeat } from "@/lib/booking";
import { checkRateLimit, handleError, json, parseBody } from "@/lib/api";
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
  const limited = checkRateLimit(req, "booking", `assign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, assignSchema);
  if (!body.ok) return body.response;
  try {
    assignSeatToGuest(id, body.data.guestId, body.data.seatId);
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
  const limited = checkRateLimit(req, "booking", `unassign:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, unassignSchema);
  if (!body.ok) return body.response;
  try {
    unassignSeat(id, body.data.seatId);
    return json({ unassigned: true });
  } catch (err) {
    return handleError(err);
  }
}
