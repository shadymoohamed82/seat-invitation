import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  requireOperator, revokeSupportAccess, useSupportAccess,
} from "@/features/access";
import {
  enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * Support break-glass D8, one grant (market-gaps2 slice B).
 * GET  — use the grant: aggregate counts only, expiry/revoke
 *        enforced at use, the use audited in both trails.
 * POST — revoke it now, with a typed reason (CSRF + step-up).
 * Operator only on both; a grant belongs to its operator.
 */
const revokeSchema = z.object({
  reason: z.string().max(500).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", "operator-support-use");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const result = await useSupportAccess({
      operatorAccountId: auth.accountId, grantId: id,
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json(result.summary);
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", "operator-support-revoke");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, revokeSchema);
  if (!body.ok) return body.response;
  try {
    const result = await revokeSupportAccess({
      operatorAccountId: auth.accountId, grantId: id,
      reason: body.data.reason ?? "",
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json({ grant: result.grant });
  } catch (err) {
    return handleError(err);
  }
}
