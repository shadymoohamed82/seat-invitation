import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  extendPass, movePass, operatorErrorResponse, requireOperator,
  revokePass, setPassCap,
} from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/operator/passes/[id] — one operator action on one
 * pass: revoke | refund | extend | cap | move (slice 4, slice A
 * §4). Operator session + CSRF + fresh step-up + typed reason on
 * EVERY action; each lands in the audit log in the same
 * transaction as the pass change. Refund/revoke executes slice
 * 3's refundPolicy — guest protection bounds the money, always.
 */
const actionSchema = z.object({
  action: z.enum(["revoke", "refund", "extend", "cap", "move"]),
  reason: z.string().max(500).optional(),
  expiresAt: z.string().max(50).optional(),
  guestCap: z.number().int().min(1).max(100000).optional(),
  targetAccountId: z.string().max(100).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", "operator-pass-action");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, actionSchema);
  if (!body.ok) return body.response;
  const base = {
    operatorAccountId: auth.accountId, passId: id,
    reason: body.data.reason ?? "",
  };
  try {
    switch (body.data.action) {
      case "revoke":
      case "refund": {
        const result = await revokePass({ ...base, mode: body.data.action });
        if (!result.ok) return operatorErrorResponse(result.code);
        return json({ pass: result.pass, policy: result.policy });
      }
      case "extend": {
        if (!body.data.expiresAt) {
          return errorResponse("An expiry date is needed.", 400, "VALIDATION_FAILED");
        }
        const result = await extendPass({ ...base, expiresAt: body.data.expiresAt });
        if (!result.ok) return operatorErrorResponse(result.code);
        return json({ pass: result.pass });
      }
      case "cap": {
        if (body.data.guestCap === undefined) {
          return errorResponse("A guest limit is needed.", 400, "VALIDATION_FAILED");
        }
        const result = await setPassCap({ ...base, guestCap: body.data.guestCap });
        if (!result.ok) return operatorErrorResponse(result.code);
        return json({ pass: result.pass });
      }
      case "move": {
        if (!body.data.targetAccountId) {
          return errorResponse("A target account is needed.", 400, "VALIDATION_FAILED");
        }
        const result = await movePass({ ...base, targetAccountId: body.data.targetAccountId });
        if (!result.ok) return operatorErrorResponse(result.code);
        return json({ pass: result.pass });
      }
    }
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
