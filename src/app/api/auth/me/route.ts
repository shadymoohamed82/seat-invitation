import { NextRequest } from "next/server";
import { listOwnedEvents } from "@/lib/host-accounts";
import { resolveAccountSession } from "@/lib/auth-middleware";
import { enforceRateLimit, handleError, json } from "@/lib/api";

/**
 * GET /api/auth/me — who is signed in, if anyone (v2.11).
 *
 * Never 401s: an anonymous visitor gets `{ signedIn: false }`, so
 * the header / dashboard can ask without gating. A signed-in host
 * gets their account plus the events they own (id + name + date) —
 * the dashboard uses that list to show "Claim this event" only
 * where it applies, and the home page can point at "my events".
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "read", "auth-me");
  if (limited) return limited;
  try {
    const session = await resolveAccountSession(req);
    if (!session) return json({ signedIn: false });
    return json({
      signedIn: true,
      account: session.account,
      events: await listOwnedEvents(session.account.id),
    });
  } catch (err) {
    return handleError(err);
  }
}
