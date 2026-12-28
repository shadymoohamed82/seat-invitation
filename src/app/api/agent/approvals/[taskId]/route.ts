import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  agentApprovalErrorResponse, agentDisabledResponse,
  decideAgentApproval, ensureAgentRecovery,
} from "@/lib/agent-approvals";
import { requireAccount } from "@/lib/auth-middleware";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * POST /api/agent/approvals/[taskId] — the account owner approves
 * or rejects one waiting agent request (AGENT_TOOLS deterministic
 * core on by default: 404 while explicitly off). Session + CSRF, rate-limited on the
 * strict preset. The body must carry back the binding hash the
 * page displayed, so approval fits that exact input and nothing
 * else; a cross-tenant or unknown task id answers 404. Approve
 * runs the existing domain function (its rules stay final);
 * reject runs nothing. Nothing is ever sent from here.
 */
const bodySchema = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  bindingHash: z.string().regex(/^[0-9a-f]{64}$/),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const off = agentDisabledResponse();
  if (off) return off;
  const limited = await enforceRateLimit(req, "auth", "agent-approvals-decide");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const { taskId } = await params;
  if (!taskId || taskId.length > 128) {
    return errorResponse("Not found", 404, "NOT_FOUND");
  }
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    await ensureAgentRecovery();
    const task = await decideAgentApproval(
      auth.account.id,
      taskId,
      body.data.decision === "approve",
      body.data.bindingHash,
    );
    // Status only: the stored input/result never ride back out.
    return json({
      task: { id: task.id, toolName: task.toolName, status: task.status },
    });
  } catch (err) {
    return agentApprovalErrorResponse(err) ?? handleError(err);
  }
}

export async function GET() {
  return agentDisabledResponse()
    ?? errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
