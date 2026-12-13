import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { requestActivation } from "@/features/access";
import { requireAccount } from "@/lib/auth-middleware";
import { accessFunnelEnabled } from "@/lib/shared/access-mode";
import { ERROR_CODES } from "@/lib/error-codes";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/events/[id]/activation/request — "I have paid,
 * please confirm" (access slice 6, awaiting-activation state).
 * Channel + optional typed reference only: there is no upload
 * and a screenshot is never proof — a person confirms the
 * money arrived. Owner account session + CSRF. Nothing is sent
 * automatically; the operator sees the request in their queue.
 * Flag off = 404, zero change.
 */
const requestSchema = z.object({
  channel: z.string().min(1).max(50),
  note: z.string().max(500).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!accessFunnelEnabled()) {
    return errorResponse(ERROR_CODES.NOT_FOUND.message, 404, "NOT_FOUND");
  }
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", `activation-request:${id}`);
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, requestSchema);
  if (!body.ok) return body.response;
  try {
    const result = await requestActivation({
      accountId: auth.account.id,
      eventId: id,
      channel: body.data.channel,
      note: body.data.note ?? null,
    });
    if (!result.ok) {
      const def = ERROR_CODES[result.code];
      return errorResponse(def.message, def.status, result.code);
    }
    return json({ requestId: result.requestId, status: result.status }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
