import { NextRequest } from "next/server";
import { listHostPassHistory } from "@/features/access";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/account/passes — the signed-in host's OWN pass
 * history (slice 4, slice A §5.4: hosts see their own pass
 * history; the operator sees all). Action + date only — never
 * the operator's identity or internal reason.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "account-passes");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    return json(await listHostPassHistory(auth.account.id));
  } catch (err) {
    return handleError(err);
  }
}

export async function POST() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
