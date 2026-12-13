import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { redeemActivationCode } from "@/features/access";
import { requireAccount } from "@/lib/auth-middleware";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { ERROR_CODES } from "@/lib/error-codes";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/events/[id]/activation/redeem — the host opens
 * their event with the one-time code (access slice 6). Owner
 * ACCOUNT session only (a secret link never spends money),
 * CSRF, and the strict authEvent rate limit (5/min) so code
 * guessing dies quickly. Wrong code / wrong account / wrong
 * event answer one generic refusal. Flag off = 404.
 */
const redeemSchema = z.object({
  code: z.string().min(1).max(64),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!accessFunnelEnabled()) {
    return errorResponse(ERROR_CODES.NOT_FOUND.message, 404, "NOT_FOUND");
  }
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `activation-redeem:${id}`);
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, redeemSchema);
  if (!body.ok) return body.response;
  try {
    const result = await redeemActivationCode({
      accountId: auth.account.id,
      eventId: id,
      code: body.data.code,
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json({
      published: true,
      publishedAt: result.publishedAt,
      guestCap: result.guestCap,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
