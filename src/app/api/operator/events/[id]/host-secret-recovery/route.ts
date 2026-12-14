import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { recoverLockedLegacyEvent, requireOperator } from "@/features/access";
import { hostLink } from "@/lib/host-auth";
import { ERROR_CODES } from "@/lib/error-codes";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/operator/events/[id]/host-secret-recovery — the
 * break-glass path for a legacy event with NO proof of ownership
 * left (no owner account, no recovery code, no host secret;
 * guardrails §13 P1.2 follow-up). Operator session + CSRF + fresh
 * step-up + typed reason; the core re-checks the operator flag
 * inside the transaction and provisions a host secret + fresh
 * recovery code in one CAS write that only fires while all three
 * proofs are still absent. An event with any proof path, and the
 * demo, answer 409 — the operator never bypasses a proof that
 * exists, and the event id alone is never proof. The raw secret
 * and recovery code return ONCE here; nothing is sent
 * automatically — the operator hands them to the verified host
 * by hand. Both audit trails record the recovery (reason in the
 * operator trail only; secrets/hashes in neither).
 */
const recoverySchema = z.object({
  reason: z.string().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", "operator-host-secret-recovery");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, recoverySchema);
  if (!body.ok) return body.response;
  try {
    const result = await recoverLockedLegacyEvent({
      operatorAccountId: auth.accountId,
      eventId: id,
      reason: body.data.reason ?? "",
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      // HOST_SECRET_CONFLICT's registry text speaks of a
      // regeneration; here it means "not a locked no-proof event".
      const message = result.code === "HOST_SECRET_CONFLICT"
        ? "This event is not a locked legacy event — it already has a way back in, so use that instead."
        : def.message;
      return errorResponse(message, def.status, result.code);
    }
    return json(
      {
        hostSecret: result.hostSecret,
        hostLink: hostLink(req.nextUrl.origin, id, result.hostSecret),
        recoveryCode: result.recoveryCode,
      },
      201,
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
