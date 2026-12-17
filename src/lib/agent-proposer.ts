/**
 * Deterministic organizer-assistant proposer — the asking side of
 * the agent runtime (flag AGENT_TOOLS, deterministic core on by default; the route
 * answers 404 while off, the approval-surface precedent).
 *
 * No model runs here: a structured proposal goes in, a pending
 * approval comes out, and nothing else happens. The proposer is a
 * fixed assistant identity, distinct from the account owner, so
 * the owner can later decide on the approval surface without ever
 * approving their own request (the runtime refuses that anyway).
 *
 * Only allowlisted write tools may be proposed, and only while
 * they require human approval: reads would execute immediately in
 * the runtime, auto-approved writes would skip the human, and
 * sensitive tools (send/delete/export/…) are never proposable
 * from here — no automatic sending, ever. Proposing therefore
 * only ever creates a pending approval; execution stays with the
 * owner's decision and the existing domain function, whose rules
 * remain final.
 *
 * Tenant = the signed-in account, taken from the session by the
 * route. The event named in the input must belong to that account
 * before anything is created: a foreign or missing event reads as
 * not found, identical either way, and leaves no task behind.
 * Server-only: the durable store imports the database.
 */
import {
  agentToolsEnabled, requiresApproval,
} from "./agent-registry";
import { AgentRuntime, hashBinding } from "./agent-runtime";
import { DbAgentStore } from "./agent-store-db";
import { createDefaultAgentRegistry } from "./agent-tools";
import { AgentError, type AgentTaskStatus } from "./agent-types";
import {
  summarizeAgentTask,
  type AgentApprovalDeps, type AgentApprovalSummary,
} from "./agent-approvals";
import { PROPOSABLE_AGENT_TOOLS } from "./agent-catalog";
import { listOwnedEvents } from "./host-accounts";

/**
 * The assistant's fixed identity in tasks and audit. Never an
 * account id: account ids are minted UUIDs, and proposeAgentTask
 * refuses outright if the two ever collide.
 */
export const ORGANIZER_ASSISTANT_ACTOR_ID = "organizer-assistant";

/**
 * Tools the assistant may propose come from the catalog
 * (agent-catalog.ts): approval-gated writes with a readable
 * approval summary and their own risk review — the same bar the
 * approval surface sets for approving them. One source, so the
 * proposer can never offer what approvals cannot summarize.
 */
const PROPOSABLE_TOOLS = PROPOSABLE_AGENT_TOOLS;

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{1,128}$/;

export interface AgentProposalRequest {
  toolName: string;
  input: unknown;
  idempotencyKey: string;
}

export interface AgentProposal {
  taskId: string;
  toolName: string;
  status: AgentTaskStatus;
  bindingHash: string;
  expiresAt: string | null;
  /** The same plain summary the approval surface will show. */
  summary: AgentApprovalSummary;
}

function resolveDeps(deps?: AgentApprovalDeps): AgentApprovalDeps {
  const resolved = deps ?? {
    store: new DbAgentStore(),
    registry: createDefaultAgentRegistry(),
    env: process.env,
  };
  if (!agentToolsEnabled(resolved.env)) {
    throw new AgentError("AGENT_DISABLED", "agent tools are off");
  }
  return resolved;
}

/**
 * Ask the assistant to propose one allowlisted write for this
 * account. Returns the pending approval (or the original task on
 * an idempotent replay); the handler is never run here.
 */
export async function proposeAgentTask(
  accountId: string,
  request: AgentProposalRequest,
  deps?: AgentApprovalDeps,
): Promise<{ proposal: AgentProposal; replayed: boolean }> {
  const resolved = resolveDeps(deps);
  if (!accountId?.trim() || accountId === ORGANIZER_ASSISTANT_ACTOR_ID) {
    throw new AgentError("TENANT_REQUIRED", "account is required");
  }
  const tool = PROPOSABLE_TOOLS.has(request.toolName)
    ? resolved.registry.get(request.toolName)
    : undefined;
  if (!tool || tool.risk !== "write" || !requiresApproval(tool)) {
    // One refusal for unknown, read, sensitive and auto-approved
    // alike: this surface proposes approval-gated writes only.
    throw new AgentError(
      "INPUT_INVALID", "this tool cannot be proposed here");
  }
  if (!IDEMPOTENCY_KEY_RE.test(request.idempotencyKey ?? "")) {
    throw new AgentError(
      "INPUT_INVALID", "idempotency key must be 1-128 safe characters");
  }
  const invalid = tool.validate(request.input);
  if (invalid) throw new AgentError("INPUT_INVALID", invalid);

  // Ownership before creation: a proposal for someone else's (or a
  // missing) event must not leave a pending task behind, and the
  // two cases must read identically.
  const input = request.input as { eventId: string };
  const owned = (await listOwnedEvents(accountId))
    .find((e) => e.id === input.eventId);
  if (!owned) throw new AgentError("TASK_NOT_FOUND", "event not found");

  const prior = await resolved.store.findByIdempotency(
    accountId, request.toolName, request.idempotencyKey);
  const replayed = prior !== undefined && prior.inputHash === hashBinding({
    tenantId: accountId, toolName: request.toolName, input: request.input,
  });

  const task = await new AgentRuntime(resolved).propose(
    {
      tenantId: accountId, eventId: input.eventId,
      actorId: ORGANIZER_ASSISTANT_ACTOR_ID, actorKind: "agent",
    },
    request.toolName, request.input, request.idempotencyKey,
  );
  if (!replayed && task.status !== "pending_approval") {
    // Unreachable behind the gates above; if a future tool ever
    // slipped through, fail loud instead of reporting a proposal
    // that quietly executed.
    throw new AgentError("TASK_STATE", `task is ${task.status}`);
  }
  const approval = task.approvalId
    ? await resolved.store.getApproval(accountId, task.approvalId)
    : undefined;
  return {
    replayed,
    proposal: {
      taskId: task.id,
      toolName: task.toolName,
      status: task.status,
      bindingHash: task.inputHash,
      expiresAt: approval?.expiresAt ?? null,
      summary: summarizeAgentTask(
        { toolName: request.toolName, input: request.input },
        owned.name),
    },
  };
}
