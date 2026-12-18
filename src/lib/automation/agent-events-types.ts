/**
 * Event-driven automation core — types (flag AGENT_AUTOMATION on
 * by default, rule-gated emit; see agent-events-catalog). Domain events land in an
 * outbox-style record, deterministic tenant rules turn them into
 * runs, and a run can only ever create an organizer task, a message
 * DRAFT, or an agent-tool PROPOSAL. There is deliberately no
 * "send" action kind: no automatic sending, ever, and approving a
 * run releases a draft/proposal for a human — it never sends and
 * never executes a domain function directly.
 */
export type AutomationActorKind = "human" | "agent" | "system";

export interface AutomationActor {
  tenantId: string;
  actorId: string;
  actorKind: AutomationActorKind;
}

/** Versioned domain-event catalog (v1). Adding a type is a review. */
export type DomainEventType =
  | "event.created" | "event.published"
  | "guest.rsvp_confirmed" | "guest.rsvp_declined" | "guest.checked_in"
  | "seating.capacity_reached"
  // Proactive reminder moments (reminder-defaults.ts): derived by the
  // sweep from system state, never authored by hand. Payloads are
  // empty — the occasion id is the whole fact.
  | "reminder.awaiting_reply" | "reminder.approvals_waiting"
  | "reminder.unseated_confirmed" | "reminder.door_not_ready";

/** Payloads carry ids and counts only — never names or contact data. */
export type DomainEventPayload = Record<string, string | number | boolean>;

export interface DomainEventInput {
  type: DomainEventType;
  version: 1;
  tenantId: string;
  /** Occasion the event belongs to; null = account level. */
  occasionId: string | null;
  /** Producer-supplied dedupe key, unique per tenant. Required. */
  idempotencyKey: string;
  occurredAt: string;
  payload: DomainEventPayload;
}

/** `dispatching` is the worker claim; its lease is `updatedAt`. */
export type OutboxStatus =
  | "pending" | "dispatching" | "dispatched" | "dead_letter";

export interface OutboxRecord extends DomainEventInput {
  id: string;
  /** sha256 over tenant+type+occasion+payload; binds replays. */
  payloadHash: string;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: string;
  lastErrorCode: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * The only things automation may do. `draft_message` creates a
 * draft a human reviews and sends manually, outside this core.
 * `propose_tool` hands a proposal to the agent runtime, whose own
 * approval and business rules remain final — no bypass.
 * `webhook_delivery` posts the approved ids/counts body to the
 * organizer's own endpoint; it always requires human approval.
 */
export type AutomationAction =
  | { kind: "organizer_task"; taskKind: string; priority: "low" | "normal" | "high" }
  | { kind: "draft_message"; templateId: string; channel: "whatsapp" | "email" | "sms" }
  | { kind: "propose_tool"; toolName: string; input: unknown }
  | { kind: "webhook_delivery"; endpointId: string };

export type ConditionOp = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "exists";

export interface AutomationCondition {
  /** Must be an allowed payload field of the trigger event. */
  field: string;
  op: ConditionOp;
  value?: string | number | boolean;
}

export interface AutomationRuleInput {
  id: string;
  tenantId: string;
  name: string;
  /** Explicit opt-in per rule; a disabled rule never fires. */
  enabled: boolean;
  trigger: DomainEventType;
  conditions: AutomationCondition[];
  action: AutomationAction;
  /** e.g. ["send"] forces human approval; cannot classify down. */
  capabilities: readonly string[];
  /** Lower runs first; ties break by rule id. Deterministic. */
  priority: number;
  maxAttempts: number;
  backoffBaseMs: number;
}

export interface AutomationRule extends AutomationRuleInput {
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AutomationRunStatus =
  | "queued" | "pending_approval" | "running" | "succeeded"
  | "failed_retry" | "dead_letter" | "rejected" | "expired" | "cancelled";

export interface AutomationApproval {
  requestedAt: string;
  expiresAt: string;
  decidedBy: string | null;
  decision: "pending" | "approved" | "rejected" | "expired";
  decidedAt: string | null;
  /** Single use: set when execution consumes the approval. */
  consumedAt: string | null;
}

export interface AutomationRun {
  id: string;
  tenantId: string;
  occasionId: string | null;
  outboxId: string;
  ruleId: string;
  eventType: DomainEventType;
  action: AutomationAction;
  /** sha256 binding tenant+event+rule+action; approval fits nothing else. */
  bindingHash: string;
  status: AutomationRunStatus;
  requiresApproval: boolean;
  approval: AutomationApproval | null;
  attempts: number;
  maxAttempts: number;
  backoffBaseMs: number;
  nextAttemptAt: string;
  /** Deterministic: one run per (outbox record, rule), ever. */
  idempotencyKey: string;
  resultRef: string | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationAuditEntry {
  id: string;
  tenantId: string;
  subjectKind: "rule" | "outbox" | "run";
  subjectId: string;
  action:
    | "rule_registered" | "rule_enabled" | "rule_disabled"
    | "event_ingested" | "event_replayed" | "event_dispatched"
    | "event_dispatch_failed" | "event_dead_letter" | "event_recovered"
    | "run_created" | "approval_requested" | "approval_approved"
    | "approval_rejected" | "approval_expired"
    | "execution_started" | "execution_succeeded" | "execution_failed"
    | "execution_dead_letter" | "execution_denied"
    | "run_cancelled" | "run_recovered";
  actorId: string;
  actorKind: AutomationActorKind;
  /** Hashes, ids and status only. Never payload or input values. */
  detail: string;
  createdAt: string;
}

/**
 * The single exit from this core. Implementations create the task /
 * draft / proposal through existing domain paths and MUST dedupe by
 * `idempotencyKey`: a crash between the port committing and the run
 * being marked succeeded replays the same key, never a second draft.
 */
export interface AutomationActionPort {
  execute(
    ctx: {
      tenantId: string; occasionId: string | null; runId: string;
      idempotencyKey: string; eventType: DomainEventType;
    },
    action: AutomationAction,
  ): Promise<{ ref: string }>;
}

export type AutomationErrorCode =
  | "AUTOMATION_DISABLED" | "TENANT_REQUIRED" | "TENANT_MISMATCH"
  | "EVENT_INVALID" | "RULE_INVALID" | "RULE_DUPLICATE" | "RULE_NOT_FOUND"
  | "ACTION_FORBIDDEN" | "IDEMPOTENCY_CONFLICT" | "RUN_NOT_FOUND"
  | "RUN_STATE" | "APPROVAL_REQUIRED" | "APPROVAL_INVALID"
  | "APPROVAL_EXPIRED" | "APPROVAL_HUMAN_ONLY" | "ACTOR_FORBIDDEN"
  | "ACTION_FAILED" | "ACTION_PERMANENT";

export class AutomationError extends Error {
  constructor(
    public code: AutomationErrorCode,
    message: string,
    /** Port failures: false = permanent, dead-letter at once. */
    public retryable = true,
  ) {
    super(message);
    this.name = "AutomationError";
  }
}
