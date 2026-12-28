/**
 * Durable automation store — the AutomationStore contract over the
 * product database (migration 045: automation_rules / _outbox /
 * _runs / _audit_log). Same SQL on SQLite and Postgres through the
 * DbAdapter (`?` placeholders, ON CONFLICT upserts — the
 * agent-store-db precedent); services never see which store is
 * behind it. Because the adapter honours the ambient transaction
 * (getDb inside withTransaction), an emit inside a business
 * transaction commits or rolls back with the business change —
 * that is the transactional-outbox property.
 *
 * Tenant isolation lives here, not in callers: every read filters
 * by tenant_id so a cross-tenant id reads as not found, and every
 * upsert/transition refuses to overwrite another tenant's row or
 * rewrite an identity/binding (the conflict UPDATE carries the
 * guard; zero changed rows = refused). Worker claims are single
 * conditional UPDATEs (transitionOutbox/transitionRun), atomic
 * across instances on both stores — two workers can never claim
 * the same record or run. Audit appends additionally require the
 * named subject to exist under the same tenant, so the trail
 * cannot be injected across tenants.
 *
 * Server-only: imports the database. Nothing constructs this while
 * AGENT_AUTOMATION is off — the emit helper and worker return
 * before touching it (agent-events-emit / -worker).
 */
import {
  getDb, hasAmbientTransaction, lockOperationId, row, rows,
  withTransaction, type DbAdapter,
} from "../db";
import type { AutomationStore } from "./agent-events-store";
import {
  AutomationError, type AutomationAuditEntry, type AutomationRule,
  type AutomationRun, type AutomationRunStatus, type OutboxRecord,
  type OutboxStatus,
} from "./agent-events-types";

type Row = Record<string, unknown>;
const str = (v: unknown): string => String(v);
const strOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : String(v);
const num = (v: unknown): number => Number(v);

function parseJson<T>(text: unknown, what: string): T {
  try {
    return JSON.parse(String(text)) as T;
  } catch {
    // Corrupt stored JSON is a data-integrity failure, named by
    // row only — the value itself is never echoed anywhere.
    throw new Error(`automation store: corrupt ${what} JSON`);
  }
}

const ruleFromRow = (r: Row): AutomationRule => ({
  id: str(r.id), tenantId: str(r.tenant_id), name: str(r.name),
  enabled: num(r.enabled) === 1,
  trigger: r.trigger_type as AutomationRule["trigger"],
  conditions: parseJson(r.conditions_json, `rule ${str(r.id)} conditions`),
  action: parseJson(r.action_json, `rule ${str(r.id)} action`),
  capabilities: parseJson(r.capabilities_json, `rule ${str(r.id)} capabilities`),
  priority: num(r.priority), maxAttempts: num(r.max_attempts),
  backoffBaseMs: num(r.backoff_base_ms), createdBy: str(r.created_by),
  createdAt: str(r.created_at), updatedAt: str(r.updated_at),
});

const outboxFromRow = (r: Row): OutboxRecord => ({
  id: str(r.id), tenantId: str(r.tenant_id),
  occasionId: strOrNull(r.occasion_id),
  type: r.event_type as OutboxRecord["type"], version: 1,
  idempotencyKey: str(r.idempotency_key), occurredAt: str(r.occurred_at),
  payload: parseJson(r.payload_json, `outbox ${str(r.id)} payload`),
  payloadHash: str(r.payload_hash), status: r.status as OutboxStatus,
  attempts: num(r.attempts), nextAttemptAt: str(r.next_attempt_at),
  lastErrorCode: strOrNull(r.last_error_code),
  createdAt: str(r.created_at), updatedAt: str(r.updated_at),
});

const runFromRow = (r: Row): AutomationRun => ({
  id: str(r.id), tenantId: str(r.tenant_id),
  occasionId: strOrNull(r.occasion_id), outboxId: str(r.outbox_id),
  ruleId: str(r.rule_id),
  eventType: r.event_type as AutomationRun["eventType"],
  action: parseJson(r.action_json, `run ${str(r.id)} action`),
  bindingHash: str(r.binding_hash), status: r.status as AutomationRunStatus,
  requiresApproval: num(r.requires_approval) === 1,
  approval: r.approval_decision === null || r.approval_decision === undefined
    ? null
    : {
        requestedAt: str(r.approval_requested_at),
        expiresAt: str(r.approval_expires_at),
        decidedBy: strOrNull(r.approval_decided_by),
        decision: r.approval_decision as NonNullable<
          AutomationRun["approval"]>["decision"],
        decidedAt: strOrNull(r.approval_decided_at),
        consumedAt: strOrNull(r.approval_consumed_at),
      },
  attempts: num(r.attempts), maxAttempts: num(r.max_attempts),
  backoffBaseMs: num(r.backoff_base_ms),
  nextAttemptAt: str(r.next_attempt_at),
  idempotencyKey: str(r.idempotency_key),
  resultRef: strOrNull(r.result_ref), errorCode: strOrNull(r.error_code),
  createdAt: str(r.created_at), updatedAt: str(r.updated_at),
});

const auditFromRow = (r: Row): AutomationAuditEntry => ({
  id: str(r.id), tenantId: str(r.tenant_id),
  subjectKind: r.subject_kind as AutomationAuditEntry["subjectKind"],
  subjectId: str(r.subject_id),
  action: r.action as AutomationAuditEntry["action"],
  actorId: str(r.actor_id),
  actorKind: r.actor_kind as AutomationAuditEntry["actorKind"],
  detail: str(r.detail), createdAt: str(r.created_at),
});

/** Mutable outbox columns, shared by upsert and CAS transition. */
const OUTBOX_SET = `status = ?, attempts = ?, next_attempt_at = ?,
  last_error_code = ?, updated_at = ?`;
const outboxMutable = (r: OutboxRecord) => [
  r.status, r.attempts, r.nextAttemptAt, r.lastErrorCode, r.updatedAt,
];
const RUN_SET = `status = ?, approval_decided_by = ?,
  approval_decision = ?, approval_decided_at = ?,
  approval_consumed_at = ?, attempts = ?, next_attempt_at = ?,
  result_ref = ?, error_code = ?, updated_at = ?`;
const runMutable = (r: AutomationRun) => [
  r.status, r.approval?.decidedBy ?? null, r.approval?.decision ?? null,
  r.approval?.decidedAt ?? null, r.approval?.consumedAt ?? null,
  r.attempts, r.nextAttemptAt, r.resultRef, r.errorCode, r.updatedAt,
];
const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ");

export class DbAutomationStore implements AutomationStore {
  /** Explicit adapter for tests; default resolves getDb() per call
   *  so transaction-bound adapters (AsyncLocalStorage) are honoured. */
  constructor(private adapter?: DbAdapter) {}

  private db(): Promise<DbAdapter> {
    return this.adapter ? Promise.resolve(this.adapter) : getDb();
  }

  async putRule(rule: AutomationRule): Promise<void> {
    const db = await this.db();
    const { changes } = await db.prepare(
      `INSERT INTO automation_rules (
         tenant_id, id, name, enabled, trigger_type, conditions_json,
         action_json, capabilities_json, priority, max_attempts,
         backoff_base_ms, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         name = excluded.name, enabled = excluded.enabled,
         trigger_type = excluded.trigger_type,
         conditions_json = excluded.conditions_json,
         action_json = excluded.action_json,
         capabilities_json = excluded.capabilities_json,
         priority = excluded.priority,
         max_attempts = excluded.max_attempts,
         backoff_base_ms = excluded.backoff_base_ms,
         updated_at = excluded.updated_at
       WHERE automation_rules.created_by = excluded.created_by`,
    ).run(
      rule.tenantId, rule.id, rule.name, rule.enabled ? 1 : 0, rule.trigger,
      JSON.stringify(rule.conditions), JSON.stringify(rule.action),
      JSON.stringify(rule.capabilities), rule.priority, rule.maxAttempts,
      rule.backoffBaseMs, rule.createdBy, rule.createdAt, rule.updatedAt,
    );
    if (changes !== 1) {
      throw new AutomationError("RULE_INVALID", "rule ownership cannot change");
    }
  }
  async insertRule(rule: AutomationRule): Promise<boolean> {
    const db = await this.db();
    const { changes } = await db.prepare(
      `INSERT INTO automation_rules (
         tenant_id, id, name, enabled, trigger_type, conditions_json,
         action_json, capabilities_json, priority, max_attempts,
         backoff_base_ms, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO NOTHING`,
    ).run(
      rule.tenantId, rule.id, rule.name, rule.enabled ? 1 : 0, rule.trigger,
      JSON.stringify(rule.conditions), JSON.stringify(rule.action),
      JSON.stringify(rule.capabilities), rule.priority, rule.maxAttempts,
      rule.backoffBaseMs, rule.createdBy, rule.createdAt, rule.updatedAt,
    );
    return changes === 1;
  }
  async getRule(tenantId: string, ruleId: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM automation_rules WHERE tenant_id = ? AND id = ?`,
    ).get(tenantId, ruleId));
    return found ? ruleFromRow(found) : undefined;
  }
  async listRules(tenantId: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_rules WHERE tenant_id = ? ORDER BY id`,
    ).all(tenantId)).map(ruleFromRow);
  }

  async putOutbox(record: OutboxRecord): Promise<void> {
    const db = await this.db();
    let changes: number;
    try {
      ({ changes } = await db.prepare(
        `INSERT INTO automation_outbox (
           id, tenant_id, occasion_id, event_type, version,
           idempotency_key, occurred_at, payload_json, payload_hash,
           status, attempts, next_attempt_at, last_error_code,
           created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status, attempts = excluded.attempts,
           next_attempt_at = excluded.next_attempt_at,
           last_error_code = excluded.last_error_code,
           updated_at = excluded.updated_at
         WHERE automation_outbox.tenant_id = excluded.tenant_id
           AND automation_outbox.payload_hash = excluded.payload_hash
           AND automation_outbox.idempotency_key = excluded.idempotency_key`,
      ).run(
        record.id, record.tenantId, record.occasionId, record.type,
        record.version, record.idempotencyKey, record.occurredAt,
        JSON.stringify(record.payload), record.payloadHash, record.status,
        record.attempts, record.nextAttemptAt, record.lastErrorCode,
        record.createdAt, record.updatedAt,
      ));
    } catch (err) {
      // Two concurrent emits with one idempotency key: the
      // UNIQUE(tenant, key) anchor lets exactly one insert; the
      // loser gets the typed conflict, never a raw DB error and
      // never a second record. The engine turns this into a
      // replay when the hash matches.
      const message = err instanceof Error ? err.message : String(err);
      if (/unique|duplicate key/i.test(message)
        && await this.findOutboxByIdempotency(
          record.tenantId, record.idempotencyKey)) {
        throw new AutomationError(
          "IDEMPOTENCY_CONFLICT", "idempotency key already used");
      }
      throw err;
    }
    if (changes !== 1) {
      throw new AutomationError(
        "EVENT_INVALID", "outbox identity cannot change");
    }
  }
  async getOutbox(tenantId: string, id: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM automation_outbox WHERE tenant_id = ? AND id = ?`,
    ).get(tenantId, id));
    return found ? outboxFromRow(found) : undefined;
  }
  async listOutbox(tenantId: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_outbox WHERE tenant_id = ?
       ORDER BY created_at, id`,
    ).all(tenantId)).map(outboxFromRow);
  }
  async findOutboxByIdempotency(tenantId: string, key: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM automation_outbox
       WHERE tenant_id = ? AND idempotency_key = ?`,
    ).get(tenantId, key));
    return found ? outboxFromRow(found) : undefined;
  }
  async listDueOutbox(nowIso: string, limit = 100, tenantId?: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_outbox
       WHERE status = 'pending' AND next_attempt_at <= ?
         AND (? IS NULL OR tenant_id = ?)
       ORDER BY occurred_at, id LIMIT ?`,
    ).all(nowIso, tenantId ?? null, tenantId ?? null,
      Math.max(0, limit))).map(outboxFromRow);
  }
  async transitionOutbox(
    record: OutboxRecord, expected: readonly OutboxStatus[],
  ): Promise<boolean> {
    if (expected.length === 0) return false;
    const db = await this.db();
    const { changes } = await db.prepare(
      `UPDATE automation_outbox SET ${OUTBOX_SET}
       WHERE id = ? AND tenant_id = ? AND payload_hash = ?
         AND idempotency_key = ?
         AND status IN (${placeholders(expected.length)})`,
    ).run(
      ...outboxMutable(record), record.id, record.tenantId,
      record.payloadHash, record.idempotencyKey, ...expected,
    );
    return changes === 1;
  }
  async listDispatchingOutbox() {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_outbox WHERE status = 'dispatching'
       ORDER BY updated_at, id`,
    ).all()).map(outboxFromRow);
  }

  async putRun(run: AutomationRun): Promise<void> {
    const db = await this.db();
    let changes: number;
    try {
      ({ changes } = await db.prepare(
        `INSERT INTO automation_runs (
           id, tenant_id, occasion_id, outbox_id, rule_id, event_type,
           action_json, binding_hash, status, requires_approval,
           approval_requested_at, approval_expires_at,
           approval_decided_by, approval_decision, approval_decided_at,
           approval_consumed_at, attempts, max_attempts,
           backoff_base_ms, next_attempt_at, idempotency_key,
           result_ref, error_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           approval_decided_by = excluded.approval_decided_by,
           approval_decision = excluded.approval_decision,
           approval_decided_at = excluded.approval_decided_at,
           approval_consumed_at = excluded.approval_consumed_at,
           attempts = excluded.attempts,
           next_attempt_at = excluded.next_attempt_at,
           result_ref = excluded.result_ref,
           error_code = excluded.error_code,
           updated_at = excluded.updated_at
         WHERE automation_runs.tenant_id = excluded.tenant_id
           AND automation_runs.rule_id = excluded.rule_id
           AND automation_runs.outbox_id = excluded.outbox_id
           AND automation_runs.binding_hash = excluded.binding_hash
           AND automation_runs.idempotency_key = excluded.idempotency_key`,
      ).run(
        run.id, run.tenantId, run.occasionId, run.outboxId, run.ruleId,
        run.eventType, JSON.stringify(run.action), run.bindingHash,
        run.status, run.requiresApproval ? 1 : 0,
        run.approval?.requestedAt ?? null, run.approval?.expiresAt ?? null,
        run.approval?.decidedBy ?? null, run.approval?.decision ?? null,
        run.approval?.decidedAt ?? null, run.approval?.consumedAt ?? null,
        run.attempts, run.maxAttempts, run.backoffBaseMs, run.nextAttemptAt,
        run.idempotencyKey, run.resultRef, run.errorCode,
        run.createdAt, run.updatedAt,
      ));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/unique|duplicate key/i.test(message)
        && await this.findRunByIdempotency(run.tenantId, run.idempotencyKey)) {
        throw new AutomationError(
          "IDEMPOTENCY_CONFLICT", "run idempotency key already used");
      }
      throw err;
    }
    if (changes !== 1) {
      throw new AutomationError(
        "RUN_STATE", "run identity/binding cannot change");
    }
  }
  async insertRun(run: AutomationRun): Promise<boolean> {
    const db = await this.db();
    try {
      const { changes } = await db.prepare(
        `INSERT INTO automation_runs (
           id, tenant_id, occasion_id, outbox_id, rule_id, event_type,
           action_json, binding_hash, status, requires_approval,
           approval_requested_at, approval_expires_at,
           approval_decided_by, approval_decision, approval_decided_at,
           approval_consumed_at, attempts, max_attempts,
           backoff_base_ms, next_attempt_at, idempotency_key,
           result_ref, error_code, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
      ).run(
        run.id, run.tenantId, run.occasionId, run.outboxId, run.ruleId,
        run.eventType, JSON.stringify(run.action), run.bindingHash,
        run.status, run.requiresApproval ? 1 : 0,
        run.approval?.requestedAt ?? null, run.approval?.expiresAt ?? null,
        run.approval?.decidedBy ?? null, run.approval?.decision ?? null,
        run.approval?.decidedAt ?? null, run.approval?.consumedAt ?? null,
        run.attempts, run.maxAttempts, run.backoffBaseMs, run.nextAttemptAt,
        run.idempotencyKey, run.resultRef, run.errorCode,
        run.createdAt, run.updatedAt,
      );
      return changes === 1;
    } catch (err) {
      // UNIQUE(tenant, idempotency_key) anchor: another worker
      // created this run first; that is a skip, never an overwrite.
      const message = err instanceof Error ? err.message : String(err);
      if (/unique|duplicate key/i.test(message)
        && await this.findRunByIdempotency(run.tenantId, run.idempotencyKey)) {
        return false;
      }
      throw err;
    }
  }
  async listExpiredApprovalRuns(nowIso: string, limit = 100, tenantId?: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_runs
       WHERE status = 'pending_approval' AND approval_expires_at < ?
         AND (? IS NULL OR tenant_id = ?)
       ORDER BY created_at, id LIMIT ?`,
    ).all(nowIso, tenantId ?? null, tenantId ?? null,
      Math.max(0, limit))).map(runFromRow);
  }
  async getRun(tenantId: string, runId: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM automation_runs WHERE tenant_id = ? AND id = ?`,
    ).get(tenantId, runId));
    return found ? runFromRow(found) : undefined;
  }
  async listRuns(tenantId: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_runs WHERE tenant_id = ?
       ORDER BY created_at, id`,
    ).all(tenantId)).map(runFromRow);
  }
  async findRunByIdempotency(tenantId: string, key: string) {
    const db = await this.db();
    const found = row<Row>(await db.prepare(
      `SELECT * FROM automation_runs
       WHERE tenant_id = ? AND idempotency_key = ?`,
    ).get(tenantId, key));
    return found ? runFromRow(found) : undefined;
  }
  async listDueRuns(nowIso: string, limit = 100, tenantId?: string) {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_runs
       WHERE status IN ('queued', 'failed_retry')
         AND next_attempt_at <= ?
         AND (? IS NULL OR tenant_id = ?)
       ORDER BY created_at, id LIMIT ?`,
    ).all(nowIso, tenantId ?? null, tenantId ?? null,
      Math.max(0, limit))).map(runFromRow);
  }
  async transitionRun(
    run: AutomationRun, expected: readonly AutomationRunStatus[],
  ): Promise<boolean> {
    if (expected.length === 0) return false;
    const db = await this.db();
    const { changes } = await db.prepare(
      `UPDATE automation_runs SET ${RUN_SET}
       WHERE id = ? AND tenant_id = ? AND rule_id = ?
         AND outbox_id = ? AND binding_hash = ?
         AND idempotency_key = ?
         AND status IN (${placeholders(expected.length)})`,
    ).run(
      ...runMutable(run), run.id, run.tenantId, run.ruleId, run.outboxId,
      run.bindingHash, run.idempotencyKey, ...expected,
    );
    return changes === 1;
  }
  async listRunningRuns() {
    const db = await this.db();
    return rows<Row>(await db.prepare(
      `SELECT * FROM automation_runs WHERE status = 'running'
       ORDER BY updated_at, id`,
    ).all()).map(runFromRow);
  }
  async listDeadLetters() {
    const db = await this.db();
    const outbox = rows<Row>(await db.prepare(
      `SELECT * FROM automation_outbox WHERE status = 'dead_letter'
       ORDER BY updated_at, id`,
    ).all()).map(outboxFromRow);
    const runs = rows<Row>(await db.prepare(
      `SELECT * FROM automation_runs WHERE status = 'dead_letter'
       ORDER BY updated_at, id`,
    ).all()).map(runFromRow);
    return { outbox, runs };
  }

  /**
   * Append one audit row with the next GLOBAL seq.
   *
   * seq is a single global sequence (readers order a tenant's
   * trail by it) and migration 045 gives it no UNIQUE index, so
   * allocating it as MAX(seq)+1 in one unserialised statement
   * races on Postgres: two concurrent appends — routinely for
   * different subjects and tenants — read the same MAX under READ
   * COMMITTED and land duplicate seq, blurring which transition
   * came first. A subject row lock alone cannot fix that
   * (different subjects take different locks), so allocation is
   * serialised itself, the agent-audit precedent: one transaction
   * locks the subject row FOR UPDATE under the tenant predicate
   * (also the cross-tenant injection check — no such subject, no
   * row), then takes the constant-key advisory xact lock that
   * serialises every allocator, then reads MAX and inserts under
   * both locks. Lock order is subject-then-allocator on purpose:
   * same-subject appends queue on the subject before touching
   * the allocator, different-subject appends queue only on the
   * allocator, and an ambient caller already holding the subject
   * row re-enters its own lock — no cycle. SQLite needs no lock
   * clauses: BEGIN IMMEDIATE serialises writers, and
   * lockOperationId is a no-op there (and on pg-mem, which has no
   * advisory locks and no concurrent writers to serialise).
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
  async appendAudit(entry: AutomationAuditEntry): Promise<void> {
    if (this.adapter) return this.appendAuditOn(this.adapter, entry);
    if (hasAmbientTransaction()) {
      return this.appendAuditOn(await getDb(), entry);
    }
    return withTransaction((tx) => this.appendAuditOn(tx, entry));
  }

  private async appendAuditOn(
    tx: DbAdapter,
    entry: AutomationAuditEntry,
  ): Promise<void> {
    // Whitelist, never interpolation of caller input: an unknown
    // subject kind names no subject of this tenant, as before.
    const subjectTable = {
      rule: "automation_rules",
      outbox: "automation_outbox",
      run: "automation_runs",
    }[entry.subjectKind] as string | undefined;
    const lock = tx.kind === "pg" ? " FOR UPDATE" : "";
    const subject = subjectTable
      ? row<{ id: string }>(
          await tx.prepare(
            `SELECT id FROM ${subjectTable}
             WHERE tenant_id = ? AND id = ?${lock}`,
          ).get(entry.tenantId, entry.subjectId),
        )
      : undefined;
    if (!subject) {
      throw new AutomationError(
        "TENANT_MISMATCH", "audit entry names no subject of this tenant");
    }
    // Constant key: every allocator queues on the same advisory
    // lock, so the MAX read below always sees the previous
    // append committed. A hash collision with a door operation
    // id only serialises two unrelated transactions briefly.
    await lockOperationId(tx, "automation-audit-seq");
    const prev = row<{ seq: number | null }>(
      await tx.prepare(
        `SELECT MAX(seq) AS seq FROM automation_audit_log`,
      ).get(),
    );
    await tx.prepare(
      `INSERT INTO automation_audit_log (
         id, tenant_id, subject_kind, subject_id, action, actor_id,
         actor_kind, detail, created_at, seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entry.id, entry.tenantId, entry.subjectKind, entry.subjectId,
      entry.action, entry.actorId, entry.actorKind, entry.detail,
      entry.createdAt, Number(prev?.seq ?? 0) + 1,
    );
  }
  async listAudit(tenantId: string, subjectId?: string) {
    const db = await this.db();
    const found = subjectId
      ? await db.prepare(
          `SELECT * FROM automation_audit_log
           WHERE tenant_id = ? AND subject_id = ?
           ORDER BY seq, created_at, id`,
        ).all(tenantId, subjectId)
      : await db.prepare(
          `SELECT * FROM automation_audit_log WHERE tenant_id = ?
           ORDER BY seq, created_at, id`,
        ).all(tenantId);
    return rows<Row>(found).map(auditFromRow);
  }
}
