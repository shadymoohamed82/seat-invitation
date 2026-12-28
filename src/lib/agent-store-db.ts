/**
 * Durable agent store — the AgentStore contract over the product
 * database (migration 044: agent_tasks / agent_approvals /
 * agent_audit_log). Same SQL on SQLite and Postgres through the
 * DbAdapter (`?` placeholders, ON CONFLICT upserts — the rate-limit
 * precedent); services never see which store is behind it.
 *
 * Tenant isolation lives here, not in callers: every read filters
 * by tenant_id so a cross-tenant id reads as not found, and every
 * upsert refuses to overwrite another tenant's row (the conflict
 * UPDATE carries a tenant guard; zero changed rows = refused).
 * Audit appends additionally require the named task to exist under
 * the same tenant, so the trail cannot be injected across tenants.
 *
 * Server-only: imports the database. Nothing constructs this while
 * AGENT_TOOLS is off — the approval routes 404 before touching it.
 */
import { randomUUID } from "node:crypto";
import {
  getDb, hasAmbientTransaction, lockOperationId, row, rows,
  withTransaction, type DbAdapter,
} from "./db";
import type { AgentStore } from "./agent-store";
import {
  AgentError,
  type AgentApproval,
  type AgentAuditEntry,
  type AgentTask,
} from "./agent-types";

type Row = Record<string, unknown>;

function parseJson(text: unknown, what: string): unknown {
  if (text === null || text === undefined) return null;
  try {
    return JSON.parse(String(text)) as unknown;
  } catch {
    // Corrupt stored JSON is a data-integrity failure, named by
    // row id only — the value itself is never echoed anywhere.
    throw new Error(`agent store: corrupt ${what} JSON`);
  }
}

const taskFromRow = (r: Row): AgentTask => ({
  id: String(r.id),
  tenantId: String(r.tenant_id),
  eventId: r.event_id === null ? null : String(r.event_id),
  toolName: String(r.tool_name),
  risk: r.risk as AgentTask["risk"],
  status: r.status as AgentTask["status"],
  input: parseJson(r.input_json, `task ${String(r.id)} input`),
  inputHash: String(r.input_hash),
  idempotencyKey: String(r.idempotency_key),
  requestedBy: String(r.requested_by),
  approvalId: r.approval_id === null ? null : String(r.approval_id),
  result: parseJson(r.result_json, `task ${String(r.id)} result`),
  errorCode: r.error_code === null ? null : String(r.error_code),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});

const approvalFromRow = (r: Row): AgentApproval => ({
  id: String(r.id),
  taskId: String(r.task_id),
  tenantId: String(r.tenant_id),
  bindingHash: String(r.binding_hash),
  requestedAt: String(r.requested_at),
  expiresAt: String(r.expires_at),
  decidedBy: r.decided_by === null ? null : String(r.decided_by),
  decision: r.decision as AgentApproval["decision"],
  decidedAt: r.decided_at === null ? null : String(r.decided_at),
  consumedAt: r.consumed_at === null ? null : String(r.consumed_at),
});

const auditFromRow = (r: Row): AgentAuditEntry => ({
  id: String(r.id),
  tenantId: String(r.tenant_id),
  taskId: String(r.task_id),
  toolName: String(r.tool_name),
  action: r.action as AgentAuditEntry["action"],
  actorId: String(r.actor_id),
  actorKind: r.actor_kind as AgentAuditEntry["actorKind"],
  detail: String(r.detail),
  createdAt: String(r.created_at),
});

export class DbAgentStore implements AgentStore {
  /** Explicit adapter for tests; default resolves getDb() per call
   *  so transaction-bound adapters (AsyncLocalStorage) are honoured. */
  constructor(private adapter?: DbAdapter) {}

  private db(): Promise<DbAdapter> {
    return this.adapter ? Promise.resolve(this.adapter) : getDb();
  }

  async putTask(task: AgentTask): Promise<void> {
    const db = await this.db();
    let changes: number;
    try {
      ({ changes } = await db.prepare(
      `INSERT INTO agent_tasks (
         id, tenant_id, event_id, tool_name, risk, status, input_json,
         input_hash, idempotency_key, requested_by, approval_id,
         result_json, error_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         event_id = excluded.event_id, status = excluded.status,
         approval_id = excluded.approval_id,
         result_json = excluded.result_json,
         error_code = excluded.error_code,
         updated_at = excluded.updated_at
       WHERE agent_tasks.tenant_id = excluded.tenant_id
         AND agent_tasks.tool_name = excluded.tool_name
         AND agent_tasks.idempotency_key = excluded.idempotency_key
         AND agent_tasks.input_hash = excluded.input_hash`,
    ).run(
      task.id, task.tenantId, task.eventId, task.toolName, task.risk,
      task.status, JSON.stringify(task.input ?? null), task.inputHash,
      task.idempotencyKey, task.requestedBy, task.approvalId,
      task.result === null || task.result === undefined
        ? null : JSON.stringify(task.result),
      task.errorCode, task.createdAt, task.updatedAt,
      ));
    } catch (err) {
      // Two concurrent proposals with one idempotency key: the
      // UNIQUE(tenant, tool, key) anchor lets exactly one insert;
      // the loser gets the typed conflict, never a raw DB error
      // and never a second task.
      const message = err instanceof Error ? err.message : String(err);
      if (/unique|duplicate key/i.test(message)
        && await this.findByIdempotency(
          task.tenantId, task.toolName, task.idempotencyKey)) {
        throw new AgentError(
          "IDEMPOTENCY_CONFLICT",
          "idempotency key already used for this tool",
        );
      }
      throw err;
    }
    if (changes !== 1) {
      throw new AgentError(
        "TENANT_MISMATCH",
        "task id already belongs to another tenant or binding",
      );
    }
  }

  async getTask(tenantId: string, taskId: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM agent_tasks WHERE tenant_id = ? AND id = ?`,
    ).get(tenantId, taskId));
    return found ? taskFromRow(found) : undefined;
  }

  async listTasks(tenantId: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM agent_tasks WHERE tenant_id = ?
       ORDER BY created_at, id`,
    ).all(tenantId)).map(taskFromRow);
  }

  async findByIdempotency(tenantId: string, toolName: string, key: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM agent_tasks
       WHERE tenant_id = ? AND tool_name = ? AND idempotency_key = ?`,
    ).get(tenantId, toolName, key));
    return found ? taskFromRow(found) : undefined;
  }

  async putApproval(approval: AgentApproval): Promise<void> {
    const db = await this.db();
    const { changes } = await db.prepare(
      `INSERT INTO agent_approvals (
         id, task_id, tenant_id, binding_hash, requested_at, expires_at,
         decided_by, decision, decided_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         decided_by = excluded.decided_by, decision = excluded.decision,
         decided_at = excluded.decided_at,
         consumed_at = excluded.consumed_at
       WHERE agent_approvals.tenant_id = excluded.tenant_id
         AND agent_approvals.task_id = excluded.task_id
         AND agent_approvals.binding_hash = excluded.binding_hash`,
    ).run(
      approval.id, approval.taskId, approval.tenantId,
      approval.bindingHash, approval.requestedAt, approval.expiresAt,
      approval.decidedBy, approval.decision, approval.decidedAt,
      approval.consumedAt,
    );
    if (changes !== 1) {
      throw new AgentError(
        "TENANT_MISMATCH",
        "approval id already belongs to another tenant or binding",
      );
    }
  }

  async claimApprovalDecision(approval: AgentApproval): Promise<boolean> {
    const db = await this.db();
    // One conditional UPDATE: the decision lands only while the
    // stored row is still pending and unconsumed, so two
    // concurrent decide() calls (double-tap, two tabs, retry)
    // cannot both win — exactly one sees changes === 1.
    const { changes } = await db.prepare(
      `UPDATE agent_approvals
       SET decided_by = ?, decision = ?, decided_at = ?
       WHERE id = ? AND tenant_id = ? AND task_id = ?
         AND binding_hash = ? AND decision = 'pending'
         AND consumed_at IS NULL`,
    ).run(
      approval.decidedBy, approval.decision, approval.decidedAt,
      approval.id, approval.tenantId, approval.taskId,
      approval.bindingHash,
    );
    return changes === 1;
  }

  async getApproval(tenantId: string, id: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM agent_approvals WHERE tenant_id = ? AND id = ?`,
    ).get(tenantId, id));
    return found ? approvalFromRow(found) : undefined;
  }

  /**
   * Append one audit row with the next GLOBAL seq.
   *
   * seq is a single global sequence (readers order a tenant's
   * trail by it) and migration 044 gives it no UNIQUE index, so
   * allocating it as MAX(seq)+1 in one unserialised statement
   * races on Postgres: two concurrent appends — routinely for
   * different tasks and tenants — read the same MAX under READ
   * COMMITTED and land duplicate seq, blurring which transition
   * came first. A parent-task row lock alone cannot fix that
   * (different tasks take different locks), so allocation is
   * serialised itself: one transaction locks the parent task
   * row FOR UPDATE under the tenant predicate (the link-resends
   * / print-version precedent; this is also the cross-tenant
   * injection check — no such task, no row), then takes the
   * constant-key advisory xact lock that serialises every
   * allocator, then reads MAX and inserts under both locks.
   * Lock order is parent-then-allocator on purpose: same-task
   * appends queue on the parent before touching the allocator,
   * different-task appends queue only on the allocator, and an
   * ambient caller already holding the parent row re-enters its
   * own lock — no cycle. SQLite needs no lock clauses: BEGIN
   * IMMEDIATE serialises writers, and lockOperationId is a
   * no-op there (and on pg-mem, which has no advisory locks and
   * no concurrent writers to serialise).
   *
   * No UNIQUE(seq) migration: it would fail to build over any
   * duplicate seq the race already wrote, and renumbering an
   * audit trail to satisfy it rewrites the proof it exists to
   * keep. The locks prevent new duplicates, history untouched.
   *
   * Transaction ownership: with no explicit adapter this joins
   * a caller's ambient transaction when one is active (the
   * allocator lock then holds until the caller commits, and a
   * caller rollback takes the audit row with it), otherwise it
   * opens its own. An explicit adapter is caller-owned: pass a
   * transaction-bound adapter for the Postgres guarantee (no
   * in-tree caller passes one today).
   */
  async appendAudit(entry: AgentAuditEntry): Promise<void> {
    if (this.adapter) return this.appendAuditOn(this.adapter, entry);
    if (hasAmbientTransaction()) {
      return this.appendAuditOn(await getDb(), entry);
    }
    return withTransaction((tx) => this.appendAuditOn(tx, entry));
  }

  private async appendAuditOn(
    tx: DbAdapter,
    entry: AgentAuditEntry,
  ): Promise<void> {
    const lock = tx.kind === "pg" ? " FOR UPDATE" : "";
    const parent = row<{ id: string }>(
      await tx.prepare(
        `SELECT id FROM agent_tasks WHERE id = ? AND tenant_id = ?${lock}`,
      ).get(entry.taskId, entry.tenantId),
    );
    if (!parent) {
      throw new AgentError(
        "TASK_NOT_FOUND",
        "audit entry names no task of this tenant",
      );
    }
    // Constant key: every allocator queues on the same advisory
    // lock, so the MAX read below always sees the previous
    // append committed. A hash collision with a door operation
    // id only serialises two unrelated transactions briefly.
    await lockOperationId(tx, "agent-audit-seq");
    const prev = row<{ seq: number | null }>(
      await tx.prepare(
        `SELECT MAX(seq) AS seq FROM agent_audit_log`,
      ).get(),
    );
    await tx.prepare(
      `INSERT INTO agent_audit_log (
         id, tenant_id, task_id, tool_name, action, actor_id,
         actor_kind, detail, created_at, seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entry.id, entry.tenantId, entry.taskId, entry.toolName,
      entry.action, entry.actorId, entry.actorKind, entry.detail,
      entry.createdAt, Number(prev?.seq ?? 0) + 1,
    );
  }

  async listAudit(tenantId: string, taskId?: string) {
    const db = await this.db();
    const found = taskId
      ? await db.prepare(
          `SELECT * FROM agent_audit_log
           WHERE tenant_id = ? AND task_id = ?
           ORDER BY seq, created_at, id`,
        ).all(tenantId, taskId)
      : await db.prepare(
          `SELECT * FROM agent_audit_log WHERE tenant_id = ?
           ORDER BY seq, created_at, id`,
        ).all(tenantId);
    return rows<Row>(found).map(auditFromRow);
  }

  /**
   * Crash recovery: terminalize every state a dead process can
   * leave undecidable, never silently re-running a handler.
   * `running`/`approved` (crash between decision claim and the
   * handler finishing) and `pending_approval` with no approval
   * row (crash mid-propose) or an already-approved/consumed
   * approval become `interrupted`; a pending task whose approval
   * was rejected/expired catches up to that decision. A pending
   * approval past its window is NOT touched: it stays listed as
   * expired until the owner decides (decide lands it expired),
   * exactly as a genuinely waiting approval survives. Without
   * this the undecidable rows sit forever:
   * undecidable, listed as pending, and idempotent replay returns
   * the dead task. Each transition is a conditional UPDATE
   * (status re-checked in the statement), so two recovering
   * instances cannot both claim one task; the winner writes the
   * hash-only audit row. Returns how many tasks this call
   * terminalized. Call once at startup, before accepting work.
   */
  async recoverInterrupted(nowIso: string): Promise<number> {
    const db = await this.db();
    const candidates = rows<Row>(await db.prepare(
      `SELECT t.id, t.tenant_id, t.tool_name, t.input_hash, t.status,
              t.approval_id, a.decision AS approval_decision,
              a.consumed_at AS approval_consumed_at
       FROM agent_tasks t
       LEFT JOIN agent_approvals a
         ON a.id = t.approval_id AND a.tenant_id = t.tenant_id
       WHERE t.status IN ('running', 'approved', 'pending_approval')
       ORDER BY t.created_at, t.id`,
    ).all());
    let recovered = 0;
    for (const task of candidates) {
      const status = String(task.status);
      const decision = task.approval_decision === null
        || task.approval_decision === undefined
        ? null : String(task.approval_decision);
      let target: "interrupted" | "rejected" | "expired" | null = null;
      if (status === "running" || status === "approved") {
        target = "interrupted";
      } else if (decision === null || decision === "approved"
        || task.approval_consumed_at) {
        target = "interrupted";
      } else if (decision === "rejected") {
        target = "rejected";
      } else if (decision === "expired") {
        target = "expired";
      }
      if (!target) continue; // waiting, or expired-but-listed
      const { changes } = await db.prepare(
        `UPDATE agent_tasks
         SET status = ?, error_code = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ? AND status = ?`,
      ).run(
        target,
        target === "interrupted" ? "INTERRUPTED" : null,
        nowIso, String(task.id), String(task.tenant_id), status,
      );
      if (changes !== 1) continue;
      recovered++;
      await this.appendAudit({
        id: randomUUID(),
        tenantId: String(task.tenant_id),
        taskId: String(task.id),
        toolName: String(task.tool_name),
        action: target === "interrupted"
          ? "task_interrupted"
          : target === "rejected"
            ? "approval_rejected" : "approval_expired",
        actorId: "system",
        actorKind: "system",
        detail: `hash=${String(task.input_hash).slice(0, 12)}`,
        createdAt: nowIso,
      });
    }
    return recovered;
  }
}
