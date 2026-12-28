import { NextRequest } from "next/server";
import { readOwnedEventAnalytics } from "@/lib/agent-analytics";
import {
  agentApprovalErrorResponse, agentDisabledResponse,
} from "@/lib/agent-approvals";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/agent/analytics/[eventId] — counts-only analytics
 * for one event the signed-in account owns (AGENT_TOOLS deterministic
 * core on by default: 404 while explicitly off, exactly like a route that does not
 * exist). Tenant = the session account; there is no account-id
 * parameter, and a foreign or missing event answers the same
 * 404. Read preset rate limit, like the approvals list; a safe
 * GET needs no CSRF token (the decide/propose mutations do).
 *
 * The payload is the events.analyze result with the English
 * agent-facing messages stripped: counts and percentages only,
 * no guest names, phones, codes or host-typed labels. Reading
 * creates no task and sends nothing.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const off = agentDisabledResponse();
  if (off) return off;
  const limited = await enforceRateLimit(req, "read", "agent-analytics");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  const { eventId } = await params;
  if (!eventId || eventId.length > 128) {
    return errorResponse("Not found", 404, "NOT_FOUND");
  }
  try {
    return json({
      analysis: await readOwnedEventAnalytics(auth.account.id, eventId),
    });
  } catch (err) {
    return agentApprovalErrorResponse(err) ?? handleError(err);
  }
}

export async function POST() {
  return agentDisabledResponse()
    ?? errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
