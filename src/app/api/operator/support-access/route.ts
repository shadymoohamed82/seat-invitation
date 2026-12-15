import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  grantSupportAccess, listSupportGrants, recordOperatorView, requireOperator,
} from "@/features/access";
import {
  enforceRateLimit, ERROR_CODES, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * Support break-glass D8 (market-gaps2 slice B).
 * GET  /api/operator/support-access — own recent grants.
 * POST /api/operator/support-access — grant one time-bound,
 * reasoned, read-only counts look into one owned event.
 * Operator only; POST adds CSRF + fresh step-up. The grant
 * confers no host authority and sends nothing.
 */
const grantSchema = z.object({
  eventId: z.string().min(1).max(200),
  reason: z.string().max(500).optional(),
  minutes: z.number().int().min(1).max(60).optional(),
});

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "operator-support-list");
  if (limited) return limited;
  const auth = await requireOperator(req);
  if (!auth.ok) return auth.response;
  try {
    const grants = await listSupportGrants(auth.accountId);
    await recordOperatorView(auth.accountId, "operator_support_grants_viewed", {
      count: grants.length,
    });
    return json({ grants });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "operator-support-grant");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, grantSchema);
  if (!body.ok) return body.response;
  try {
    const result = await grantSupportAccess({
      operatorAccountId: auth.accountId, eventId: body.data.eventId,
      reason: body.data.reason ?? "", minutes: body.data.minutes,
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json({ grant: result.grant }, 201);
  } catch (err) {
    return handleError(err);
  }
}
