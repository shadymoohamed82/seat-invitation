import { NextRequest } from "next/server";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { joinWaitlist, WaitlistNotEligibleError } from "@/features/door-rush";
import { getGuestByToken } from "@/features/guests";
import { enforceRateLimit, errorResponse, handleError, json, validateTokenParam } from "@/lib/api";
import { rateLimitScopeHash } from "@/lib/rate-limit";

/**
 * Guest waitlist (Wave 4 Slice 4): the hall is full, the guest asks
 * to wait instead of hitting a dead end. The host sees them in the
 * exception inbox and messages them personally if a seat frees —
 * nothing is ever sent automatically. Idempotent.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const valid = validateTokenParam(token);
  if (!valid.ok) return valid.response;
  const limited = await enforceRateLimit(req, "booking", `waitlist:${rateLimitScopeHash(token)}`);
  if (limited) return limited;
  try {
    const guest = await getGuestByToken(token);
    if (!guest) return errorResponse("Invitation not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId: guest.eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: guest.eventId, action: "guest_reply" });
    if (lifetimeGate) return lifetimeGate;
    return json(await joinWaitlist(guest.id));
  } catch (err) {
    // Declined / arrived / already-seated: a plain state conflict,
    // never a 500 (Recovery4-B3).
    if (err instanceof WaitlistNotEligibleError) {
      return errorResponse(err.message, 409, "CONFLICT");
    }
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
