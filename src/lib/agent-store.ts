/**
 * Agent task persistence — store contract + in-memory reference
 * implementation with JSON snapshot/restore. The durable adapter
 * needs a migration (docs/agentic-tools.md gives the schema);
 * migrations are outside slice A ownership, so nothing here
 * creates tables behind the migration system's back.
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
  appendAudit(entry: AgentAuditEntry): Promise<void>;
  listAudit(tenantId: string, taskId?: string): Promise<AgentAuditEntry[]>;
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
  async appendAudit(entry: AgentAuditEntry): Promise<void> {
    this.audit.push(clone(entry));
  }
  async listAudit(tenantId: string, taskId?: string) {
    return this.audit
      .filter((e) => e.tenantId === tenantId && (!taskId || e.taskId === taskId))
      .map(clone);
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
