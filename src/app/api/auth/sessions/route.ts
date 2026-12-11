import { NextRequest } from "next/server";
import { listSessions, publicSession } from "@/lib/host-accounts";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, handleError, json } from "@/lib/api";

/**
 * GET /api/auth/sessions — the signed-in host's sessions (v2.11).
 * Newest first; each row says which device it is (label), when it
 * was last seen, and whether it is THIS session — so the host can
 * tell devices apart and revoke one without guessing. No hashes
 * ever leave the server.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "auth-sessions");
  if (limited) return limited;
  try {
    const auth = await requireAccount(req);
    if (!auth.ok) return auth.response;
    const sessions = await listSessions(auth.account.id);
    return json({ sessions: sessions.map((s) => publicSession(s, auth.session.id)) });
  } catch (err) {
    return handleError(err);
  }
}
