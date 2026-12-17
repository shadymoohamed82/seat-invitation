/**
 * Agentic slice A — core types (flag on by default (deterministic core), see
 * agent-registry). An agent tool is a named, tenant-scoped wrapper
 * around an existing domain function. The runtime never mutates
 * product data itself and never bypasses the domain function:
 * approval authorizes *asking* the business rule, it does not
 * override its answer.
 */
export type AgentRisk = "read" | "write" | "sensitive";
export type AgentActorKind = "agent" | "human" | "system";

export interface AgentTenantContext {
  /** Account/workspace that owns everything touched. Required. */
  tenantId: string;
  /** Event scope when the tool is event-bound; null = account level. */
  eventId: string | null;
  actorId: string;
  actorKind: AgentActorKind;
}

export type AgentTaskStatus =
  | "pending_approval" | "approved" | "running" | "succeeded"
  | "failed" | "rejected" | "expired" | "cancelled" | "interrupted";

export interface AgentToolDefinition<I = unknown, O = unknown> {
  /** Stable dotted name, e.g. "guests.list". Unique in a registry. */
  name: string;
  description: string;
  risk: AgentRisk;
  /** Capability tags, e.g. ["send"] — some force sensitive (registry). */
  capabilities: readonly string[];
  /** Return an error string, or null when the input is acceptable. */
  validate: (input: I) => string | null;
  /** The existing domain function. Its rules are final. */
  handler: (ctx: AgentTenantContext, input: I) => Promise<O>;
  /** Write tools only: may run without approval. Sensitive never. */
  autoApproveWrite?: boolean;
}

export interface AgentApproval {
  id: string;
  taskId: string;
  tenantId: string;
  /** sha256 binding tenant+tool+input; approval fits nothing else. */
  bindingHash: string;
  requestedAt: string;
  expiresAt: string;
  decidedBy: string | null;
  decision: "pending" | "approved" | "rejected" | "expired";
  decidedAt: string | null;
  /** Single use: set when execution consumes the approval. */
  consumedAt: string | null;
}

export interface AgentTask {
  id: string;
  tenantId: string;
  eventId: string | null;
  toolName: string;
  risk: AgentRisk;
  status: AgentTaskStatus;
  /** Canonical input; stored for resume, never written to audit. */
  input: unknown;
  inputHash: string;
  idempotencyKey: string;
  requestedBy: string;
  approvalId: string | null;
  result: unknown;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentAuditEntry {
  id: string;
  tenantId: string;
  taskId: string;
  toolName: string;
  action:
    | "task_created" | "approval_requested" | "approval_approved"
    | "approval_rejected" | "approval_expired" | "execution_started"
    | "execution_succeeded" | "execution_failed" | "execution_denied"
    | "idempotent_replay" | "task_cancelled" | "task_interrupted";
  actorId: string;
  actorKind: AgentActorKind;
  /** Hash + status only. Never input values, secrets, or results. */
  detail: string;
  createdAt: string;
}

export type AgentErrorCode =
  | "AGENT_DISABLED" | "TENANT_REQUIRED" | "TOOL_NOT_FOUND"
  | "TOOL_DUPLICATE" | "TOOL_INVALID" | "INPUT_INVALID"
  | "APPROVAL_REQUIRED" | "APPROVAL_INVALID" | "APPROVAL_EXPIRED"
  | "APPROVAL_SELF" | "TENANT_MISMATCH" | "IDEMPOTENCY_CONFLICT"
  | "TASK_NOT_FOUND" | "TASK_STATE" | "HANDLER_FAILED";

export class AgentError extends Error {
  constructor(public code: AgentErrorCode, message: string) {
    super(message);
    this.name = "AgentError";
  }
}
