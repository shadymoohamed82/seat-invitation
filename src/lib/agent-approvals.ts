/**
 * Agent approval surface — the human side of the agent runtime
 * (flag AGENT_TOOLS, off by default; routes answer 404 while off,
 * the team-workspaces precedent, and the organizer page 404s too).
 *
 * Who may approve: the signed-in account owner of the tenant, and
 * nobody else. Tenant = account id, taken from the session by the
 * route — there is no account-id parameter to tamper with, so a
 * cross-tenant task id reads as not found. The requester can never
 * approve their own task (runtime rule), approvals stay bound to
 * tenant + tool + exact input, expire, and are single-use.
 *
 * What-you-see-is-what-you-approve: the list carries a human
 * summary of the exact input plus its binding hash; the decide
 * call must send that hash back, so a task that changed since the
 * page loaded cannot be approved blind. A tool with no summary
 * here cannot be approved from this surface at all (rejecting it
 * stays possible) — a new tool earns approval only with a summary
 * a person can actually read. Approval still only authorizes
 * asking the existing domain function; its rules remain final.
 *
 * Nothing is ever sent from here, and guests/door never see this
 * surface. Server-only: the durable store imports the database.
 */
import type { NextResponse } from "next/server";
import { errorResponse } from "./api";
import { agentToolsEnabled, type AgentToolRegistry } from "./agent-registry";
import { AgentRuntime } from "./agent-runtime";
import type { AgentStore } from "./agent-store";
import { DbAgentStore } from "./agent-store-db";
import { createDefaultAgentRegistry } from "./agent-tools";
import {
  AgentError, type AgentRisk, type AgentTask,
} from "./agent-types";
import { listOwnedEvents } from "./host-accounts";

export interface AgentApprovalDeps {
  store: AgentStore;
  registry: AgentToolRegistry;
  env?: Record<string, string | undefined>;
  now?: () => Date;
}

function defaultDeps(): AgentApprovalDeps {
  return {
    store: new DbAgentStore(),
    registry: createDefaultAgentRegistry(),
    env: process.env,
  };
}

function resolveDeps(deps?: AgentApprovalDeps): AgentApprovalDeps {
  const resolved = deps ?? defaultDeps();
  if (!agentToolsEnabled(resolved.env)) {
    throw new AgentError("AGENT_DISABLED", "agent tools are off");
  }
  return resolved;
}

/** 404 while the flag is off — the surface does not exist. */
export function agentDisabledResponse(): NextResponse | null {
  return agentToolsEnabled()
    ? null
    : errorResponse("Not found", 404, "NOT_FOUND");
}

/**
 * Crash recovery, once per process before the surface accepts
 * work: tasks a dead process left running become interrupted,
 * never silently re-run. A failed recovery clears the memo so the
 * next request retries instead of serving on a broken store.
 */
let recovery: Promise<number> | null = null;
export function ensureAgentRecovery(
  deps?: AgentApprovalDeps,
): Promise<number> {
  if (!recovery) {
    const resolved = resolveDeps(deps);
    recovery = new AgentRuntime(resolved).recoverInterrupted()
      .catch((err: unknown) => {
        recovery = null;
        throw err;
      });
  }
  return recovery;
}

export function __resetAgentRecoveryForTests(): void {
  recovery = null;
}

/**
 * The exact input, in words a person can judge. Allowlisted per
 * tool; anything else is "unknown" and cannot be approved here.
 * Structured fields only — the page localizes, this never renders
 * copy and never carries guest data.
 */
export type AgentApprovalSummary =
  | {
      kind: "events.rename";
      eventId: string;
      eventName: string | null;
      newName: string;
    }
  | { kind: "unknown"; toolName: string };

function summarize(task: AgentTask): AgentApprovalSummary {
  const input = task.input as Record<string, unknown> | null;
  if (
    task.toolName === "events.rename"
    && input !== null && typeof input === "object"
    && typeof input.eventId === "string"
    && typeof input.name === "string"
  ) {
    return {
      kind: "events.rename",
      eventId: input.eventId,
      eventName: null,
      newName: input.name,
    };
  }
  return { kind: "unknown", toolName: task.toolName };
}

export interface PendingAgentApproval {
  taskId: string;
  toolName: string;
  risk: AgentRisk;
  requestedAt: string;
  expiresAt: string | null;
  expired: boolean;
  bindingHash: string;
  summary: AgentApprovalSummary;
}

/** Pending approvals for this account only, oldest first. */
export async function listPendingAgentApprovals(
  accountId: string,
  deps?: AgentApprovalDeps,
): Promise<PendingAgentApproval[]> {
  const resolved = resolveDeps(deps);
  const now = (resolved.now ?? (() => new Date()))().getTime();
  const tasks = (await resolved.store.listTasks(accountId))
    .filter((t) => t.status === "pending_approval");
  const owned = new Map(
    (await listOwnedEvents(accountId)).map((e) => [e.id, e.name]),
  );
  const pending: PendingAgentApproval[] = [];
  for (const task of tasks) {
    const approval = task.approvalId
      ? await resolved.store.getApproval(accountId, task.approvalId)
      : undefined;
    const summary = summarize(task);
    if (summary.kind === "events.rename") {
      summary.eventName = owned.get(summary.eventId) ?? null;
    }
    pending.push({
      taskId: task.id,
      toolName: task.toolName,
      risk: task.risk,
      requestedAt: task.createdAt,
      expiresAt: approval?.expiresAt ?? null,
      expired: approval !== undefined
        && now > Date.parse(approval.expiresAt),
      bindingHash: task.inputHash,
      summary,
    });
  }
  return pending;
}

/**
 * The owner's decision on one pending task. The binding hash the
 * page displayed must come back unchanged; the runtime then
 * re-checks tenant, requester, expiry, stored binding and
 * single-use before the handler is ever asked.
 */
export async function decideAgentApproval(
  accountId: string,
  taskId: string,
  approve: boolean,
  bindingHash: string,
  deps?: AgentApprovalDeps,
): Promise<AgentTask> {
  const resolved = resolveDeps(deps);
  const task = await resolved.store.getTask(accountId, taskId);
  if (!task) throw new AgentError("TASK_NOT_FOUND", "task not found");
  if (bindingHash !== task.inputHash) {
    throw new AgentError(
      "APPROVAL_INVALID",
      "this request changed since it was shown — reload and review it again",
    );
  }
  if (approve && summarize(task).kind === "unknown") {
    throw new AgentError(
      "APPROVAL_INVALID",
      "this request cannot be approved here — it has no readable summary",
    );
  }
  const runtime = new AgentRuntime(resolved);
  return runtime.decide(
    {
      tenantId: accountId, eventId: task.eventId,
      actorId: accountId, actorKind: "human",
    },
    taskId,
    approve,
  );
}

/**
 * AgentError → HTTP, using only codes already in the registry
 * (a new code would need an OpenAPI regeneration; these routes
 * are excluded from the spec while the flag is off). Returns
 * null for anything else so the route falls to handleError.
 */
export function agentApprovalErrorResponse(
  err: unknown,
): NextResponse | null {
  if (!(err instanceof AgentError)) return null;
  switch (err.code) {
    case "AGENT_DISABLED":
    case "TASK_NOT_FOUND":
    case "TOOL_NOT_FOUND":
    case "TENANT_MISMATCH":
      // Cross-tenant and flag-off read exactly like not found.
      return errorResponse("Not found", 404, "NOT_FOUND");
    case "APPROVAL_SELF":
      return errorResponse(
        "The person who asked for this cannot approve it.",
        403, "FORBIDDEN",
      );
    case "APPROVAL_EXPIRED":
      return errorResponse(
        "This request has expired — ask for it again if it is still wanted.",
        409, "CONFLICT",
      );
    case "APPROVAL_INVALID":
    case "APPROVAL_REQUIRED":
    case "TASK_STATE":
    case "IDEMPOTENCY_CONFLICT":
      return errorResponse(err.message, 409, "CONFLICT");
    case "INPUT_INVALID":
      return errorResponse(err.message, 400, "VALIDATION_FAILED");
    default:
      return null;
  }
}
