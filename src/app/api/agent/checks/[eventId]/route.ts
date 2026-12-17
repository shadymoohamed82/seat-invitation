import { NextRequest } from "next/server";
import { readOwnedEventChecks } from "@/lib/agent-checks";
import {
  agentApprovalErrorResponse, agentDisabledResponse,
} from "@/lib/agent-approvals";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/agent/checks/[eventId] — guest-list quality +
 * readiness for one event the signed-in account owns
 * (AGENT_TOOLS deterministic core on by default: 404 while
 * explicitly off, exactly like a route that does not exist).
 * Tenant = the session account; there is no account-id
 * parameter, and a foreign or missing event answers the same
 * 404. Read preset rate limit, like the analytics sibling; a
 * safe GET needs no CSRF token.
 *
 * The payload is the guests.quality + ops.readiness results:
 * kinds and counts only, no guest names, phones, codes or
 * host-typed labels. Reading creates no task and sends nothing.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const off = agentDisabledResponse();
  if (off) return off;
  const limited = await enforceRateLimit(req, "read", "agent-checks");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  const { eventId } = await params;
  if (!eventId || eventId.length > 128) {
    return errorResponse("Not found", 404, "NOT_FOUND");
  }
  try {
    return json({
      checks: await readOwnedEventChecks(auth.account.id, eventId),
    });
  } catch (err) {
    return agentApprovalErrorResponse(err) ?? handleError(err);
  }
}

export async function POST() {
  return agentDisabledResponse()
    ?? errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
