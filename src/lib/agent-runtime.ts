/**
 * Agent runtime — the one path from an agent's intent to a domain
 * function. Order is fixed and cannot be reordered by callers:
 * flag -> tenant -> tool -> validate -> idempotency -> approval
 * (sensitive/write) -> handler (business rules, final) -> audit.
 * Every transition is audited with hashes only, never values.
 */
import { createHash, randomUUID } from "node:crypto";
import { agentToolsEnabled, requiresApproval, type AgentToolRegistry } from "./agent-registry";
import type { AgentStore } from "./agent-store";
import {
  AgentError, type AgentApproval, type AgentAuditEntry,
  type AgentTask, type AgentTenantContext,
} from "./agent-types";

/** Stable JSON: key order never changes a hash or a binding. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

export const hashBinding = (parts: unknown): string =>
  createHash("sha256").update(stableStringify(parts)).digest("hex");

export interface AgentRuntimeOptions {
  registry: AgentToolRegistry;
  store: AgentStore;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  approvalTtlMs?: number;
}

export class AgentRuntime {
  private now: () => Date;
  private ttl: number;
  constructor(private opts: AgentRuntimeOptions) {
    this.now = opts.now ?? (() => new Date());
    this.ttl = opts.approvalTtlMs ?? 15 * 60 * 1000;
  }

  private guard(ctx: AgentTenantContext): void {
    if (!agentToolsEnabled(this.opts.env)) {
      throw new AgentError("AGENT_DISABLED", "agent tools are off");
    }
    if (!ctx.tenantId?.trim() || !ctx.actorId?.trim()) {
      throw new AgentError("TENANT_REQUIRED", "tenant and actor are required");
    }
  }

  private async audit(
    ctx: AgentTenantContext, task: AgentTask,
    action: AgentAuditEntry["action"], detail: string,
  ): Promise<void> {
    await this.opts.store.appendAudit({
      id: randomUUID(), tenantId: task.tenantId, taskId: task.id,
      toolName: task.toolName, action, actorId: ctx.actorId,
      actorKind: ctx.actorKind, detail, createdAt: this.now().toISOString(),
    });
  }

  private async save(ctx: AgentTenantContext, task: AgentTask): Promise<AgentTask> {
    task.updatedAt = this.now().toISOString();
    await this.opts.store.putTask(task);
    return task;
  }

  /**
   * Propose a tool call. Read/auto-approved-write tasks execute
   * immediately; the rest persist as pending_approval and nothing
   * runs until a human approves that exact binding.
   */
  async propose(
    ctx: AgentTenantContext, toolName: string,
    input: unknown, idempotencyKey: string,
  ): Promise<AgentTask> {
    this.guard(ctx);
    const tool = this.opts.registry.get(toolName);
    if (!tool) throw new AgentError("TOOL_NOT_FOUND", `unknown tool: ${toolName}`);
    if (!idempotencyKey?.trim()) {
      throw new AgentError("INPUT_INVALID", "idempotency key is required");
    }
    const invalid = tool.validate(input);
    if (invalid) throw new AgentError("INPUT_INVALID", invalid);
    const inputHash = hashBinding({ tenantId: ctx.tenantId, toolName, input });

    const prior = await this.opts.store.findByIdempotency(
      ctx.tenantId, toolName, idempotencyKey,
    );
    if (prior) {
      if (prior.inputHash !== inputHash) {
        throw new AgentError(
          "IDEMPOTENCY_CONFLICT",
          "idempotency key already used with different input",
        );
      }
      await this.audit(ctx, prior, "idempotent_replay", `hash=${inputHash.slice(0, 12)}`);
      return prior;
    }

    const at = this.now().toISOString();
    const task: AgentTask = {
      id: randomUUID(), tenantId: ctx.tenantId, eventId: ctx.eventId,
      toolName, risk: tool.risk, status: "pending_approval",
      input, inputHash, idempotencyKey, requestedBy: ctx.actorId,
      approvalId: null, result: null, errorCode: null,
      createdAt: at, updatedAt: at,
    };
    try {
      await this.opts.store.putTask(task);
    } catch (err) {
      // Concurrent propose with the same key: the durable UNIQUE
      // anchor let exactly one insert win and this caller lost.
      // Same input is a replay of the winner, never a conflict —
      // only a different input under the key conflicts.
      if (!(err instanceof AgentError)
        || err.code !== "IDEMPOTENCY_CONFLICT") throw err;
      const winner = await this.opts.store.findByIdempotency(
        ctx.tenantId, toolName, idempotencyKey,
      );
      if (!winner || winner.inputHash !== inputHash) throw err;
      await this.audit(ctx, winner, "idempotent_replay",
        `hash=${inputHash.slice(0, 12)}`);
      return winner;
    }
    await this.audit(ctx, task, "task_created", `risk=${tool.risk} hash=${inputHash.slice(0, 12)}`);

    if (!requiresApproval(tool)) return this.execute(ctx, task);
    const approval: AgentApproval = {
      id: randomUUID(), taskId: task.id, tenantId: ctx.tenantId,
      bindingHash: inputHash, requestedAt: at,
      expiresAt: new Date(this.now().getTime() + this.ttl).toISOString(),
      decidedBy: null, decision: "pending", decidedAt: null, consumedAt: null,
    };
    task.approvalId = approval.id;
    await this.opts.store.putApproval(approval);
    await this.save(ctx, task);
    await this.audit(ctx, task, "approval_requested", `expires=${approval.expiresAt}`);
    return task;
  }

  /** Human decision. Agents cannot approve, least of all themselves. */
  async decide(
    ctx: AgentTenantContext, taskId: string, approve: boolean,
  ): Promise<AgentTask> {
    this.guard(ctx);
    const task = await this.mustTask(ctx, taskId);
    if (ctx.actorKind !== "human") {
      throw new AgentError("APPROVAL_SELF", "only a human can approve");
    }
    if (ctx.actorId === task.requestedBy) {
      throw new AgentError("APPROVAL_SELF", "requester cannot approve own task");
    }
    if (task.status !== "pending_approval" || !task.approvalId) {
      throw new AgentError("TASK_STATE", `task is ${task.status}`);
    }
    const approval = await this.opts.store.getApproval(ctx.tenantId, task.approvalId);
    if (!approval || approval.bindingHash !== task.inputHash
      || approval.taskId !== task.id
      || approval.tenantId !== task.tenantId) {
      throw new AgentError("APPROVAL_INVALID", "approval does not bind this task");
    }
    // The binding is only as strong as the stored input: recompute
    // it, so a row tampered after proposal (what the human saw is
    // no longer what would run) can never execute under the
    // original approval. Proven RED by tests/agent-safety-fixture.
    if (hashBinding({ tenantId: task.tenantId, toolName: task.toolName,
      input: task.input }) !== task.inputHash) {
      await this.audit(ctx, task, "execution_denied",
        "stored input does not match approval binding");
      throw new AgentError("APPROVAL_INVALID",
        "stored input does not match approval binding");
    }
    // A decision already recorded is final, even if the task row
    // never caught up (crash between the two writes): a rejected
    // or expired approval can never be re-decided into execution.
    if (approval.decision !== "pending" || approval.consumedAt) {
      throw new AgentError(
        "TASK_STATE", `approval already ${approval.decision}`);
    }
    if (this.now().getTime() > Date.parse(approval.expiresAt)) {
      approval.decision = "expired";
      if (!await this.opts.store.claimApprovalDecision(approval)) {
        throw new AgentError("TASK_STATE", "approval already decided");
      }
      task.status = "expired";
      await this.save(ctx, task);
      await this.audit(ctx, task, "approval_expired", `hash=${task.inputHash.slice(0, 12)}`);
      throw new AgentError("APPROVAL_EXPIRED", "approval window has passed");
    }
    approval.decision = approve ? "approved" : "rejected";
    approval.decidedBy = ctx.actorId;
    approval.decidedAt = this.now().toISOString();
    // Atomic single-use claim: a concurrent decide() that loses
    // here must not audit an approval or reach the handler.
    if (!await this.opts.store.claimApprovalDecision(approval)) {
      throw new AgentError("TASK_STATE", "approval already decided");
    }
    if (!approve) {
      task.status = "rejected";
      await this.save(ctx, task);
      await this.audit(ctx, task, "approval_rejected", `by=${ctx.actorId}`);
      return task;
    }
    await this.audit(ctx, task, "approval_approved", `by=${ctx.actorId}`);
    task.status = "approved";
    await this.save(ctx, task);
    return this.execute(ctx, task, approval);
  }

  async cancel(ctx: AgentTenantContext, taskId: string): Promise<AgentTask> {
    this.guard(ctx);
    const task = await this.mustTask(ctx, taskId);
    if (task.status !== "pending_approval" && task.status !== "approved") {
      throw new AgentError("TASK_STATE", `task is ${task.status}`);
    }
    task.status = "cancelled";
    await this.save(ctx, task);
    await this.audit(ctx, task, "task_cancelled", `hash=${task.inputHash.slice(0, 12)}`);
    return task;
  }

  /**
   * Startup crash recovery: tasks a dead process left running,
   * approved-but-never-ran, or pending with a decided/expired/
   * missing approval terminalize (never silently re-run); a
   * genuinely waiting approval survives. Flag-gated like
   * everything else; call once before accepting work.
   */
  async recoverInterrupted(): Promise<number> {
    if (!agentToolsEnabled(this.opts.env)) {
      throw new AgentError("AGENT_DISABLED", "agent tools are off");
    }
    return this.opts.store.recoverInterrupted
      ? this.opts.store.recoverInterrupted(this.now().toISOString())
      : 0;
  }

  async getTask(ctx: AgentTenantContext, taskId: string): Promise<AgentTask> {
    this.guard(ctx);
    return this.mustTask(ctx, taskId);
  }

  private async mustTask(ctx: AgentTenantContext, taskId: string): Promise<AgentTask> {
    const task = await this.opts.store.getTask(ctx.tenantId, taskId);
    if (!task) throw new AgentError("TASK_NOT_FOUND", "task not found");
    return task;
  }

  private async execute(
    ctx: AgentTenantContext, task: AgentTask, approval?: AgentApproval,
  ): Promise<AgentTask> {
    const tool = this.opts.registry.get(task.toolName);
    if (!tool) throw new AgentError("TOOL_NOT_FOUND", `unknown tool: ${task.toolName}`);
    // Final guard on every path (approved or auto): the handler
    // only ever receives the exact input that was hashed.
    if (hashBinding({ tenantId: task.tenantId, toolName: task.toolName,
      input: task.input }) !== task.inputHash) {
      await this.audit(ctx, task, "execution_denied",
        "stored input does not match binding");
      throw new AgentError("APPROVAL_INVALID",
        "stored input does not match binding");
    }
    if (requiresApproval(tool)) {
      const ok = approval && approval.decision === "approved"
        && approval.bindingHash === task.inputHash && !approval.consumedAt
        && approval.tenantId === task.tenantId;
      if (!ok) {
        await this.audit(ctx, task, "execution_denied", "approval missing/invalid/consumed");
        throw new AgentError("APPROVAL_REQUIRED", "human approval required");
      }
      approval.consumedAt = this.now().toISOString();
      await this.opts.store.putApproval(approval);
    }
    task.status = "running";
    await this.save(ctx, task);
    await this.audit(ctx, task, "execution_started", `hash=${task.inputHash.slice(0, 12)}`);
    try {
      // Handler context is rebuilt from the task, not the approver:
      // the domain function sees the owning tenant, and its rules
      // (capacity, permissions, lifecycle) decide the outcome.
      task.result = await tool.handler(
        { tenantId: task.tenantId, eventId: task.eventId,
          actorId: task.requestedBy, actorKind: "agent" },
        task.input,
      ) ?? null;
      task.status = "succeeded";
      await this.save(ctx, task);
      await this.audit(ctx, task, "execution_succeeded", `hash=${task.inputHash.slice(0, 12)}`);
    } catch (err) {
      task.status = "failed";
      task.errorCode = err instanceof AgentError ? err.code : "HANDLER_FAILED";
      await this.save(ctx, task);
      await this.audit(ctx, task, "execution_failed", `code=${task.errorCode}`);
    }
    return task;
  }
}
