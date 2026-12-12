import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { getEvent, publicEvent } from "@/features/events";
import { isDemoEvent, verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import { claimEvent } from "@/lib/host-accounts";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/events/[id]/claim — claim an event into the signed-in
 * host's account (v2.11, Phase 3).
 *
 * Proof first: the host proves the secret link OR the recovery code
 * for this event — the same proof that opens the dashboard today.
 * Then the claim is the atomic conditional UPDATE in claimEvent:
 * exactly one account can win an unowned event. Claiming is
 * ADDITIVE — the secret link, recovery code and deputy keep working
 * afterwards; claiming never retires them. The demo event can never
 * be claimed (it belongs to everyone). An event owned by another
 * account answers 409 ALREADY_CLAIMED without naming the owner.
 *
 * Cookie-auth mutation (CSRF required). An event with no secret and
 * no recovery code cannot be proved — its host provisions a link
 * from the dashboard gate first (POST /api/events/[id]/host-secret),
 * then claims with it.
 */
const claimSchema = z.object({
  secret: z.string().min(1).max(200).optional(),
  recoveryCode: z.string().min(1).max(40).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", `claim:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, claimSchema);
  if (!body.ok) return body.response;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    if (isDemoEvent(id)) {
      return errorResponse("The demo event cannot be claimed — it belongs to everyone.", 403);
    }
    // Proof: secret link or recovery code — one of them must check out.
    if (body.data.secret !== undefined) {
      if (!(await verifyHostSecret(id, body.data.secret))) {
        return errorResponse("That host link is wrong.", 403, "WRONG_SECRET");
      }
    } else if (body.data.recoveryCode !== undefined) {
      if (!(await verifyRecoveryCode(id, body.data.recoveryCode))) {
        return errorResponse("That recovery code is wrong.", 403, "WRONG_RECOVERY_CODE");
      }
    } else {
      return errorResponse(
        "Claiming needs the host link or the recovery code for this event.",
        403,
      );
    }
    const result = await claimEvent(id, auth.account.id);
    if (result.outcome === "owned_by_other") {
      return errorResponse("This event already belongs to another account.", 409, "ALREADY_CLAIMED");
    }
    if (result.outcome === "no_event") return errorResponse("Event not found", 404);
    return json({
      claimed: true,
      alreadyOwned: result.outcome === "already_mine",
      event: publicEvent(event),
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
