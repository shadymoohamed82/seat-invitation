import { NextRequest } from "next/server";
import { clearAuthCookies, revokeSession } from "@/lib/host-accounts";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * DELETE /api/auth/sessions/[id] — revoke one session (v2.11).
 * Signed-in hosts only, cookie-auth mutation (CSRF required). A
 * session that belongs to another account — or is already gone —
 * answers 404 without saying which. Revoking THIS session also
 * clears its cookies, so the browser stops sending a dead token.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "auth", "auth-session-revoke");
  if (limited) return limited;
  try {
    if (!id || id.length > 100) return errorResponse("Session not found", 404, "SESSION_NOT_FOUND");
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    const revoked = await revokeSession(id, auth.account.id);
    if (!revoked) return errorResponse("That session is not signed in anymore.", 404, "SESSION_NOT_FOUND");
    const res = json({ revoked: true });
    if (id === auth.session.id) clearAuthCookies(res);
    return res;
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
