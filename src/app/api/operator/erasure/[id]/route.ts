import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { requireOperator } from "@/features/access";
import {
  executeErasureRequest, reviewErasureRequest,
} from "@/features/account-data";
import {
  enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * POST /api/operator/erasure/[id] — review or execute one
 * erasure request (market-gaps2 slice B). Operator session +
 * CSRF + fresh step-up + typed reason for every action; execute
 * additionally needs the typed ERASE confirm and a prior
 * approval. The core re-checks the operator flag and the
 * blockers inside its transaction. Nothing is sent anywhere.
 */
const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    reason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("reject"),
    reason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("execute"),
    reason: z.string().max(500).optional(),
    confirm: z.string().max(20).optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", "operator-erasure-action");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, actionSchema);
  if (!body.ok) return body.response;
  try {
    const result = body.data.action === "execute"
      ? await executeErasureRequest({
          operatorAccountId: auth.accountId, requestId: id,
          reason: body.data.reason ?? "", confirm: body.data.confirm ?? "",
        })
      : await reviewErasureRequest({
          operatorAccountId: auth.accountId, requestId: id,
          decision: body.data.action, reason: body.data.reason ?? "",
        });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json(result);
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
