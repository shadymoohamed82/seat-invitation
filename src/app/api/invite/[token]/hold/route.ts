import { NextRequest } from "next/server";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { inviteHoldBodySchema as holdSchema } from "@/lib/shared/api-schemas/invite";
import { holdSeat, releaseHold } from "@/features/seating";
import { getGuestByToken } from "@/features/guests";
import { getEvent } from "@/features/events";
import { listSeats } from "@/features/seating";
import { createHoldRequest } from "@/features/guests";
import { loadInvitePayload, type InvitePayload } from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, parseBody, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";


/**
 * S-22: the fresh invite payload, attached to the hold response so
 * the client applies it instead of re-fetching the whole GET. Never
 * throws the action away: if the payload cannot be built (guest or
 * event gone between the mutation and the read — vanishingly rare),
 * the action still answers with its own fields and the client falls
 * back to its GET.
 */
async function invitePayload(token: string): Promise<InvitePayload | undefined> {
  const result = await loadInvitePayload(token);
  return result.kind === "ok" ? result.payload : undefined;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await enforceRateLimit(req, "booking", `hold:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const body = await parseBody(req, holdSchema);
  if (!body.ok) return body.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;
    // v2.7 (control dial): in approval mode a tap does NOT take the
    // seat — it creates a request the host approves (202 + code
    // HOLD_PENDING). Instant mode is unchanged.
    const event = await getEvent(guest.eventId);
    if (event?.pickMode === "approval") {
      const request = await createHoldRequest(guest.id, body.data.seatId);
      // v2.8 Wave 2: auto-approve-clean approved this pick at
      // creation — the guest holds the seat now, so answer the plain
      // 200 hold (the invite flow goes to confirm, never to a queue
      // it does not need to wait in).
      if (request.status === "approved") {
        return json({
          seat: (await listSeats(guest.eventId)).find((s) => s.id === body.data.seatId) ?? null,
          holdExpiresAt: request.holdExpiresAt ?? null,
          invite: await invitePayload(token),
        });
      }
      return json(
        { code: "HOLD_PENDING", requestId: request.id, request, invite: await invitePayload(token) },
        202,
      );
    }
    const result = await holdSeat(guest.id, body.data.seatId);
    return json({ ...result, invite: await invitePayload(token) });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "booking", `hold:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const body = await parseBody(req, holdSchema);
  if (!body.ok) return body.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    await releaseHold(guest.id, body.data.seatId);
    return json({ released: true });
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
