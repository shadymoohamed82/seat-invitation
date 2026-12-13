import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { issueActivationCode, requireOperator } from "@/features/access";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { ERROR_CODES } from "@/lib/error-codes";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/operator/activation-codes — generate the one-time
 * manual-activation code (access slice 6). Operator session +
 * CSRF + fresh step-up + typed reason; the code is bound to one
 * account + one event, stored hashed, and returned exactly
 * once here. Nothing is sent automatically — the operator
 * passes it to the host by hand. Flag off = 404, zero change.
 */
const issueSchema = z.object({
  accountId: z.string().min(1).max(100),
  eventId: z.string().min(1).max(100),
  guestCap: z.number().int().min(1).max(100000),
  channel: z.string().min(1).max(50),
  priceMinor: z.number().int().min(0).optional(),
  currency: z.string().max(10).optional(),
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  if (!accessFunnelEnabled()) {
    return errorResponse(ERROR_CODES.NOT_FOUND.message, 404, "NOT_FOUND");
  }
  const limited = await enforceRateLimit(req, "auth", "operator-activation-code");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, issueSchema);
  if (!body.ok) return body.response;
  try {
    const result = await issueActivationCode({
      operatorAccountId: auth.accountId,
      accountId: body.data.accountId,
      eventId: body.data.eventId,
      guestCap: body.data.guestCap,
      channel: body.data.channel,
      priceMinor: body.data.priceMinor ?? null,
      currency: body.data.currency ?? null,
      reason: body.data.reason ?? "",
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json(
      {
        code: result.code,
        codeId: result.codeId,
        expiresAt: result.expiresAt,
        guestCap: result.guestCap,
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
