/**
 * Agent task persistence — store contract + in-memory reference
 * implementation with JSON snapshot/restore. The durable adapter
 * is agent-store-db.ts over migration 044; this in-memory store
 * remains the reference for tests/evals.
 *
 * Tenant isolation lives in the store, not the caller: every read
 * is tenant-scoped and a cross-tenant id reads as "not found",
 * never as someone else's row.
 */
import type { AgentApproval, AgentAuditEntry, AgentTask } from "./agent-types";

export interface AgentStore {
  putTask(task: AgentTask): Promise<void>;
  getTask(tenantId: string, taskId: string): Promise<AgentTask | undefined>;
  listTasks(tenantId: string): Promise<AgentTask[]>;
  findByIdempotency(
    tenantId: string, toolName: string, key: string,
  ): Promise<AgentTask | undefined>;
  putApproval(approval: AgentApproval): Promise<void>;
  getApproval(tenantId: string, id: string): Promise<AgentApproval | undefined>;
  /** Atomically record a decision ONLY while the stored approval is
   *  still pending and unconsumed (same tenant/task/binding).
   *  Returns false when another decision already landed — the
   *  single-use claim that makes concurrent decide() calls safe:
   *  exactly one caller wins, the rest must not execute. */
  claimApprovalDecision(approval: AgentApproval): Promise<boolean>;
  appendAudit(entry: AgentAuditEntry): Promise<void>;
  listAudit(tenantId: string, taskId?: string): Promise<AgentAuditEntry[]>;
  /** Crash recovery: running -> interrupted, never silently re-run.
   *  Returns how many tasks this call interrupted. */
  recoverInterrupted?(nowIso: string): Promise<number>;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export class MemoryAgentStore implements AgentStore {
  private tasks = new Map<string, AgentTask>();
  private approvals = new Map<string, AgentApproval>();
  private audit: AgentAuditEntry[] = [];

  async putTask(task: AgentTask): Promise<void> {
    this.tasks.set(task.id, clone(task));
  }
  async getTask(tenantId: string, taskId: string) {
    const t = this.tasks.get(taskId);
    return t && t.tenantId === tenantId ? clone(t) : undefined;
  }
  async listTasks(tenantId: string) {
    return [...this.tasks.values()]
      .filter((t) => t.tenantId === tenantId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }
  async findByIdempotency(tenantId: string, toolName: string, key: string) {
    const t = [...this.tasks.values()].find(
      (x) => x.tenantId === tenantId && x.toolName === toolName
        && x.idempotencyKey === key,
    );
    return t ? clone(t) : undefined;
  }
  async putApproval(approval: AgentApproval): Promise<void> {
    this.approvals.set(approval.id, clone(approval));
  }
  async getApproval(tenantId: string, id: string) {
    const a = this.approvals.get(id);
    return a && a.tenantId === tenantId ? clone(a) : undefined;
  }
  async claimApprovalDecision(approval: AgentApproval): Promise<boolean> {
    // No await between check and set: atomic within the process.
    const stored = this.approvals.get(approval.id);
    if (!stored || stored.decision !== "pending" || stored.consumedAt
      || stored.tenantId !== approval.tenantId
      || stored.taskId !== approval.taskId
      || stored.bindingHash !== approval.bindingHash) {
      return false;
    }
    this.approvals.set(approval.id, clone(approval));
    return true;
  }
  async appendAudit(entry: AgentAuditEntry): Promise<void> {
    this.audit.push(clone(entry));
  }
  async listAudit(tenantId: string, taskId?: string) {
    return this.audit
      .filter((e) => e.tenantId === tenantId && (!taskId || e.taskId === taskId))
      .map(clone);
  }

  async recoverInterrupted(nowIso: string): Promise<number> {
    let recovered = 0;
    for (const task of this.tasks.values()) {
      if (task.status !== "running") continue;
      task.status = "interrupted";
      task.errorCode = "INTERRUPTED";
      task.updatedAt = nowIso;
      recovered++;
      this.audit.push({
        id: `recovered-${task.id}`, tenantId: task.tenantId,
        taskId: task.id, toolName: task.toolName,
        action: "task_interrupted", actorId: "system",
        actorKind: "system",
        detail: `hash=${task.inputHash.slice(0, 12)}`,
        createdAt: nowIso,
      });
    }
    return recovered;
  }

  /** Durable snapshot: everything needed to resume after restart. */
  snapshot(): string {
    return JSON.stringify({
      tasks: [...this.tasks.values()],
      approvals: [...this.approvals.values()],
      audit: this.audit,
    });
  }

  /**
   * Restore a snapshot. A task left "running" by a crash becomes
   * "interrupted": its handler may or may not have committed, so
   * it is never silently re-run — a human decides, and the
   * idempotency key still guards a deliberate retry.
   */
  static restore(json: string): MemoryAgentStore {
    const data = JSON.parse(json) as {
      tasks: AgentTask[]; approvals: AgentApproval[]; audit: AgentAuditEntry[];
    };
    const store = new MemoryAgentStore();
    for (const t of data.tasks) {
      store.tasks.set(t.id, t.status === "running"
        ? { ...t, status: "interrupted", errorCode: "INTERRUPTED" } : t);
    }
    for (const a of data.approvals) store.approvals.set(a.id, a);
    store.audit = data.audit;
    return store;
  }
}
