import { NextRequest } from "next/server";
import {
  agentApprovalErrorResponse, agentDisabledResponse,
  ensureAgentRecovery, listPendingAgentApprovals,
} from "@/lib/agent-approvals";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/agent/approvals — agent requests waiting for the
 * signed-in account owner's decision (AGENT_TOOLS deterministic
 * core on by default: 404 while explicitly off, exactly like a route that does not
 * exist). Tenant = the session account; there is no account-id
 * parameter, so another account's requests are unreachable here.
 * Summaries + binding hashes only — no guest data, nothing sent.
 */
export async function GET(req: NextRequest) {
  const off = agentDisabledResponse();
  if (off) return off;
  const limited = await enforceRateLimit(req, "read", "agent-approvals");
  if (limited) return limited;
  const auth = await requireAccount(req);
  if (!auth.ok) return auth.response;
  try {
    await ensureAgentRecovery();
    return json({
      approvals: await listPendingAgentApprovals(auth.account.id),
    });
  } catch (err) {
    return agentApprovalErrorResponse(err) ?? handleError(err);
  }
}

export async function POST() {
  return agentDisabledResponse()
    ?? errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
