import { NextRequest } from "next/server";
import { provisionResetCode } from "@/lib/host-accounts";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * POST /api/auth/reset-code — mint a fresh reset code (v2.11).
 * Signed-in hosts only, cookie-auth mutation (CSRF required). The
 * new code is returned ONCE and the old one stops working — the
 * host must save the new one the same way they saved the first.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "auth", "reset-code");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const resetCode = await provisionResetCode(auth.account.id);
    return json({ resetCode });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
