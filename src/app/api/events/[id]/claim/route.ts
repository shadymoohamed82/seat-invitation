import { NextRequest } from "next/server";
import { claimEventBodySchema as claimSchema } from "@/lib/shared/api-schemas/events";
import { getEvent, publicEvent } from "@/features/events";
import { isDemoEvent, verifyHostSecret } from "@/lib/host-auth";
import { verifyRecoveryCode } from "@/lib/host-recovery";
import { claimEvent, getEventOwnerAccountId } from "@/lib/host-accounts";
import { accountAuthorityEnabled } from "@/lib/shared/account-authority-mode";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/events/[id]/claim — claim an event into the signed-in
 * host's account (v2.11, Phase 3).
 *
 * Proof first: the host proves the secret link OR the recovery code
 * for this event — the same proof that opens the dashboard today.
 * Then the claim is the atomic conditional UPDATE in claimEvent:
 * exactly one account can win an unowned event. Under account
 * authority (default-on) the claim RETIRES the secret link,
 * recovery code and deputy in the same transaction — the account
 * is the authority from then on; only under the explicit
 * ORGANIZER_ACCOUNT_AUTHORITY=off rollback is claiming additive.
 * An event the caller already owns needs no proof re-typed: the
 * signed-in owner re-claiming is how a pre-activation claim's
 * still-live secret retires. The demo event can never be claimed
 * (it belongs to everyone). An event owned by another account
 * answers 409 ALREADY_CLAIMED without naming the owner.
 *
 * Cookie-auth mutation (CSRF required). An unowned event with no
 * secret and no recovery code cannot be proved here — that locked
 * legacy shape is the operator break-glass path, never a
 * self-serve link mint under account authority.
 */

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
    // Already the caller's own event: the session is the proof.
    // claimEvent's already_mine path retires any legacy secret
    // hashes still standing under account authority, so a rollback
    // can never resurrect them.
    if (accountAuthorityEnabled()
        && (await getEventOwnerAccountId(id)) === auth.account.id) {
      const owned = await claimEvent(id, auth.account.id);
      return json({
        claimed: true,
        alreadyOwned: owned.outcome === "already_mine",
        event: publicEvent(event),
      });
    }
    // Proof: secret link or recovery code — one of them must check out.
    if (body.data.secret !== undefined) {
      if (!(await verifyHostSecret(id, body.data.secret))) {
        return errorResponse("That management link is wrong.", 403, "WRONG_SECRET");
      }
    } else if (body.data.recoveryCode !== undefined) {
      if (!(await verifyRecoveryCode(id, body.data.recoveryCode))) {
        return errorResponse("That recovery code is wrong.", 403, "WRONG_RECOVERY_CODE");
      }
    } else {
      return errorResponse(
        "Claiming needs the management link or the recovery code for this event.",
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
