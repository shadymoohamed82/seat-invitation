import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  agentApprovalErrorResponse, agentDisabledResponse,
  ensureAgentRecovery,
} from "@/lib/agent-approvals";
import { proposeAgentTask } from "@/lib/agent-proposer";
import { requireAccount } from "@/lib/auth-middleware";
import {
  enforceRateLimit, errorResponse, handleError, json, parseBody,
} from "@/lib/api";

/**
 * POST /api/agent/propose — the signed-in account owner asks the
 * deterministic organizer assistant to propose one allowlisted
 * write (AGENT_TOOLS, on by default: 404 while explicitly off, exactly like
 * a route that does not exist). Session + CSRF, rate-limited on
 * the strict preset. Tenant = the session account; there is no
 * account-id parameter, and a foreign or missing event answers
 * 404 with nothing created.
 *
 * Proposing only ever creates a pending approval under the fixed
 * assistant identity — it never executes, never sends, and the
 * owner still decides on the approval surface. Same idempotency
 * key + same input replays the original task (200); the same key
 * with different input is a 409 conflict.
 */
const bodySchema = z.strictObject({
  toolName: z.string().min(1).max(64),
  input: z.record(z.string(), z.unknown()).refine(
    (value) => JSON.stringify(value).length <= 8192,
    "input is too large",
  ),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),
});

export async function POST(req: NextRequest) {
  const off = agentDisabledResponse();
  if (off) return off;
  const limited = await enforceRateLimit(req, "auth", "agent-propose");
  if (limited) return limited;
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  try {
    await ensureAgentRecovery();
    const { proposal, replayed } = await proposeAgentTask(
      auth.account.id, body.data);
    return json({ proposal, replayed }, replayed ? 200 : 201);
  } catch (err) {
    return agentApprovalErrorResponse(err) ?? handleError(err);
  }
}

export async function GET() {
  return agentDisabledResponse()
    ?? errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
