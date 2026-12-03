import { NextRequest } from "next/server";
import { z } from "zod";
import { holdSeat, releaseHold } from "@/lib/booking";
import { getGuestByToken } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { createHoldRequest } from "@/lib/hold-requests";
import { checkRateLimit, errorResponse, handleError, json, parseBody, validateTokenParam } from "@/lib/api";
import { idSchema } from "@/lib/sanitize";

const holdSchema = z.object({ seatId: idSchema });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = checkRateLimit(req, "booking", `hold:${token}`);
  if (limited) return limited;
  const body = await parseBody(req, holdSchema);
  if (!body.ok) return body.response;
  try {
    const guest = getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    // v2.7 (control dial): in approval mode a tap does NOT take the
    // seat — it creates a request the host approves (202 + code
    // HOLD_PENDING). Instant mode is unchanged.
    const event = getEvent(guest.eventId);
    if (event?.pickMode === "approval") {
      const request = createHoldRequest(guest.id, body.data.seatId);
      return json(
        { code: "HOLD_PENDING", requestId: request.id, request },
        202,
      );
    }
    const result = holdSeat(guest.id, body.data.seatId);
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const body = await parseBody(req, holdSchema);
  if (!body.ok) return body.response;
  try {
    const guest = getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    releaseHold(guest.id, body.data.seatId);
    return json({ released: true });
  } catch (err) {
    return handleError(err);
  }
}
