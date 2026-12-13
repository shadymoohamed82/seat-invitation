import { NextRequest } from "next/server";
import { publishEvent } from "@/features/access";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, ERROR_CODES, errorResponse, handleError, json } from "@/lib/api";

/**
 * POST /api/events/[id]/publish — the publish boundary (access
 * slice 1, slice A §5.2). Owner ACCOUNT session only: a secret
 * link or deputy secret is authentication, never entitlement, and
 * deliberately loses power here — money actions belong to an
 * accountable identity (slice A §5.3). Attaches one available pass
 * of the owner's account atomically; re-publishing is an
 * idempotent no-op success. No body: the pass is chosen
 * server-side (smallest covering), never client-supplied.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "authEvent", `publish:${id}`);
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  try {
    const result = await publishEvent({ eventId: id, accountId: auth.account.id });
    if (!result.ok) {
      const status = result.code === "EVENT_NOT_FOUND" ? 404 : 403;
      return errorResponse(ERROR_CODES[result.code].message, status, result.code);
    }
    return json({
      published: true,
      alreadyPublished: result.alreadyPublished,
      publishedAt: result.publishedAt,
      guestCap: result.guestCap,
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Wrong-method calls answer the unified shape (S-25). */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
