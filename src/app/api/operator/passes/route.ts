import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import { grantPass, operatorErrorResponse, requireOperator } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/operator/passes — grant one pass (slice 4, slice A
 * §4: the Fiverr/manual fulfilment tap). Operator session + CSRF
 * + fresh step-up + typed reason; idempotent on
 * (source, sourceRef) so a replayed fulfilment grants once.
 * Slice 6's manual activation code calls the same grantPass core.
 */
const grantSchema = z.object({
  targetAccountId: z.string().min(1).max(100),
  guestCap: z.number().int().min(1).max(100000),
  source: z.string().min(1).max(50),
  sourceRef: z.string().max(200).optional(),
  priceMinor: z.number().int().min(0).optional(),
  currency: z.string().max(10).optional(),
  note: z.string().max(500).optional(),
  expiresAt: z.string().max(50).optional(),
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "operator-grant");
  if (limited) return limited;
  const auth = await requireOperator(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, grantSchema);
  if (!body.ok) return body.response;
  try {
    const result = await grantPass({
      operatorAccountId: auth.accountId,
      targetAccountId: body.data.targetAccountId,
      guestCap: body.data.guestCap,
      source: body.data.source,
      sourceRef: body.data.sourceRef ?? null,
      priceMinor: body.data.priceMinor ?? null,
      currency: body.data.currency ?? null,
      note: body.data.note ?? null,
      expiresAt: body.data.expiresAt ?? null,
      reason: body.data.reason ?? "",
    });
    if (!result.ok) return operatorErrorResponse(result.code);
    return json({ pass: result.pass, duplicate: result.duplicate }, result.duplicate ? 200 : 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
