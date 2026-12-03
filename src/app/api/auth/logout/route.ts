import { NextRequest } from "next/server";
import { clearAuthCookies, revokeSession } from "@/lib/host-accounts";
import { requireAccount } from "@/lib/auth-middleware";
import { checkRateLimit, handleError, json } from "@/lib/api";

/**
 * POST /api/auth/logout — revoke THIS session and clear its cookies
 * (v2.11). A cookie-auth mutation, so it needs the CSRF token
 * (requireAccount with mutating). Other devices stay signed in —
 * "sign out everywhere" is the session list's revoke-all path.
 */
export async function POST(req: NextRequest) {
  const limited = await checkRateLimit(req, "auth", "logout");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req, { mutating: true });
    if (!auth.ok) return auth.response;
    await revokeSession(auth.session.id, auth.account.id);
    const res = json({ signedOut: true });
    clearAuthCookies(res);
    return res;
  } catch (err) {
    return handleError(err);
  }
}
