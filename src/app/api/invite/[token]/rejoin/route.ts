import { NextRequest } from "next/server";
import { gateAccess, gateGuestCap, gateLinkLifetime } from "@/features/access";
import { getGuestByToken } from "@/features/guests";
import { getEvent } from "@/features/events";
import { getDb } from "@/lib/db";
import { enforceRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

/** A guest who declined can change their mind — status back to INVITED. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const limited = await enforceRateLimit(req, "booking", `rejoin:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;
    if (guest.status !== "DECLINED") {
      return json({ guest });
    }
    // Access slice 3: rejoining makes the party billable again —
    // published overflow admits-and-reconciles (never strand a
    // returning guest); cancelled was refused above, calmly.
    const capGate = await gateGuestCap(guest.eventId, guest.partySize, "rejoin");
    if (capGate) return capGate;
    // A general-link guest who declined while unapproved (legacy
    // rows from before the instant default, or approval mode)
    // rejoins under today's dial: instant mode approves them
    // straight away instead of stranding them back in a queue
    // the organizer never opted into; approval mode waits again.
    const event = await getEvent(guest.eventId);
    const approveNow =
      guest.source === "general" && !guest.approved && event?.pickMode !== "approval";
    await (await getDb()).prepare(
      approveNow
        ? `UPDATE guests SET status = 'INVITED', approved = 1 WHERE id = ?`
        : `UPDATE guests SET status = 'INVITED' WHERE id = ?`,
    ).run(guest.id);
    return json({
      guest: {
        ...guest,
        status: "INVITED" as const,
        ...(approveNow ? { approved: true } : {}),
      },
    });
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
