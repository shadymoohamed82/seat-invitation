/**
 * Webhook storage (S5b, migration 050) — tenant-scoped rows for
 * endpoints, deliveries and the audit trail. Every query carries
 * tenant_id: a foreign id reads as not found, never as data.
 * No body and no secret exist in these tables (see the
 * migration header); a delivery stores the pinned body hash and
 * attempt bookkeeping only.
 *
 * Server-only: imports the database.
 */
import { randomUUID } from "node:crypto";
import {
  getDb, hasAmbientTransaction, lockOperationId, row, rows,
  withTransaction, type DbAdapter,
} from "../db";
import { AutomationError } from "../automation/agent-events-types";

export interface WebhookEndpoint {
  id: string;
  tenantId: string;
  url: string;
  enabled: boolean;
  secretVersion: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
}

export type WebhookDeliveryStatus =
  | "pending" | "sending" | "succeeded" | "failed_retry" | "dead_letter";

export interface WebhookDelivery {
  id: string;
  tenantId: string;
  endpointId: string;
  runId: string;
  occasionId: string | null;
  eventType: string;
  bodyHash: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  nextAttemptAt: string | null;
  lastStatus: number | null;
  lastErrorCode: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type Row = Record<string, unknown>;
const endpointFromRow = (r: Row): WebhookEndpoint => ({
  id: String(r.id), tenantId: String(r.tenant_id), url: String(r.url),
  enabled: Number(r.enabled) === 1,
  secretVersion: Number(r.secret_version),
  createdBy: String(r.created_by), createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
  disabledAt: r.disabled_at == null ? null : String(r.disabled_at),
});
const deliveryFromRow = (r: Row): WebhookDelivery => ({
  id: String(r.id), tenantId: String(r.tenant_id),
  endpointId: String(r.endpoint_id), runId: String(r.run_id),
  occasionId: r.occasion_id == null ? null : String(r.occasion_id),
  eventType: String(r.event_type), bodyHash: String(r.body_hash),
  status: r.status as WebhookDeliveryStatus,
  attempts: Number(r.attempts),
  nextAttemptAt: r.next_attempt_at == null ? null : String(r.next_attempt_at),
  lastStatus: r.last_status == null ? null : Number(r.last_status),
  lastErrorCode: r.last_error_code == null ? null : String(r.last_error_code),
  approvedBy: r.approved_by == null ? null : String(r.approved_by),
  approvedAt: r.approved_at == null ? null : String(r.approved_at),
  createdAt: String(r.created_at), updatedAt: String(r.updated_at),
});

export async function insertEndpoint(e: WebhookEndpoint): Promise<void> {
  await (await getDb()).prepare(
    `INSERT INTO webhook_endpoints
       (id, tenant_id, url, enabled, secret_version, created_by,
        created_at, updated_at, disabled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(e.id, e.tenantId, e.url, e.enabled ? 1 : 0, e.secretVersion,
    e.createdBy, e.createdAt, e.updatedAt, e.disabledAt);
}

export async function getEndpoint(
  tenantId: string, endpointId: string,
): Promise<WebhookEndpoint | null> {
  const found = row<Row>(await (await getDb()).prepare(
    `SELECT * FROM webhook_endpoints WHERE id = ? AND tenant_id = ?`,
  ).get(endpointId, tenantId));
  return found ? endpointFromRow(found) : null;
}

export async function listEndpoints(
  tenantId: string,
): Promise<WebhookEndpoint[]> {
  return rows<Row>(await (await getDb()).prepare(
    `SELECT * FROM webhook_endpoints WHERE tenant_id = ?
     ORDER BY created_at ASC, id ASC LIMIT 50`,
  ).all(tenantId)).map(endpointFromRow);
}

/** Exact endpoint count for the tenant (the create cap reads this
 * inside its tenant lock; the bounded list above must not decide it). */
export async function countEndpoints(tenantId: string): Promise<number> {
  const found = row<{ n: number }>(await (await getDb()).prepare(
    `SELECT COUNT(*) AS n FROM webhook_endpoints WHERE tenant_id = ?`,
  ).get(tenantId));
  return Number(found?.n ?? 0);
}

/**
 * Atomic secret rotation: the version increments in the row
 * itself and RETURNING hands back the version THIS rotation
 * landed. A read-modify-write of the whole row let concurrent
 * rotations both write version N+1 (same derived secret, the
 * previous secret never pushed out of the candidate window)
 * and let a rotation racing a disable write its stale
 * enabled=1 back over the kill switch. This statement touches
 * no column but the version, so it can neither collide with a
 * sibling rotation nor resurrect a disabled endpoint; the
 * tenant predicate keeps a foreign id reading as not found
 * (null), exactly like getEndpoint.
 */
export async function rotateEndpointSecret(
  tenantId: string, endpointId: string, at: string,
): Promise<WebhookEndpoint | null> {
  const found = row<Row>(await (await getDb()).prepare(
    `UPDATE webhook_endpoints
     SET secret_version = secret_version + 1, updated_at = ?
     WHERE id = ? AND tenant_id = ?
     RETURNING *`,
  ).get(at, endpointId, tenantId));
  return found ? endpointFromRow(found) : null;
}

/**
 * Atomic enable/disable, the kill switch: writes only the
 * enabled columns, so a disable racing a rotation cannot
 * write back a stale secret_version and un-rotate the secret
 * (and an enable cannot either). Null = no such endpoint for
 * this tenant.
 */
export async function setEndpointEnabled(
  tenantId: string, endpointId: string, enabled: boolean, at: string,
): Promise<WebhookEndpoint | null> {
  const found = row<Row>(await (await getDb()).prepare(
    `UPDATE webhook_endpoints
     SET enabled = ?, disabled_at = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ?
     RETURNING *`,
  ).get(enabled ? 1 : 0, enabled ? null : at, at, endpointId, tenantId));
  return found ? endpointFromRow(found) : null;
}

/** Insert the delivery anchor, or return the existing row (dedupe). */
export async function ensureDelivery(
  d: WebhookDelivery,
): Promise<WebhookDelivery> {
  const db = await getDb();
  const existing = await getDeliveryByRun(d.tenantId, d.runId, d.endpointId);
  if (existing) return existing;
  try {
    await db.prepare(
      `INSERT INTO webhook_deliveries
         (id, tenant_id, endpoint_id, run_id, occasion_id, event_type,
          body_hash, status, attempts, next_attempt_at, last_status,
          last_error_code, approved_by, approved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(d.id, d.tenantId, d.endpointId, d.runId, d.occasionId,
      d.eventType, d.bodyHash, d.status, d.attempts, d.nextAttemptAt,
      d.lastStatus, d.lastErrorCode, d.approvedBy, d.approvedAt,
      d.createdAt, d.updatedAt);
    return d;
  } catch (err) {
    const winner = await getDeliveryByRun(d.tenantId, d.runId, d.endpointId);
    if (winner) return winner;
    throw err;
  }
}

export async function getDeliveryByRun(
  tenantId: string, runId: string, endpointId: string,
): Promise<WebhookDelivery | null> {
  const found = row<Row>(await (await getDb()).prepare(
    `SELECT * FROM webhook_deliveries
     WHERE tenant_id = ? AND run_id = ? AND endpoint_id = ?`,
  ).get(tenantId, runId, endpointId));
  return found ? deliveryFromRow(found) : null;
}

export async function listDeliveries(
  tenantId: string, limit = 30,
): Promise<WebhookDelivery[]> {
  return rows<Row>(await (await getDb()).prepare(
    `SELECT * FROM webhook_deliveries WHERE tenant_id = ?
     ORDER BY created_at DESC, id DESC LIMIT ?`,
  ).all(tenantId, Math.max(0, Math.min(limit, 100)))).map(deliveryFromRow);
}

/**
 * Claim one attempt: pending/failed_retry -> sending in a single
 * conditional write (attempts rides the same write). A `sending`
 * row past its lease is reclaimable by naming its exact
 * updated_at, so two workers can never both send one attempt.
 */
export async function claimDelivery(
  tenantId: string, deliveryId: string, at: string, leaseMs: number,
): Promise<boolean> {
  const db = await getDb();
  const fresh = await db.prepare(
    `UPDATE webhook_deliveries
     SET status = 'sending', attempts = attempts + 1, updated_at = ?
     WHERE id = ? AND tenant_id = ?
       AND status IN ('pending', 'failed_retry')`,
  ).run(at, deliveryId, tenantId);
  if (fresh.changes === 1) return true;
  const staleBefore = new Date(Date.parse(at) - leaseMs).toISOString();
  const reclaimed = await db.prepare(
    `UPDATE webhook_deliveries
     SET status = 'sending', attempts = attempts + 1, updated_at = ?
     WHERE id = ? AND tenant_id = ? AND status = 'sending'
       AND updated_at <= ?`,
  ).run(at, deliveryId, tenantId, staleBefore);
  return reclaimed.changes === 1;
}

export async function finishDelivery(
  tenantId: string, deliveryId: string,
  patch: {
    status: WebhookDeliveryStatus; nextAttemptAt: string | null;
    lastStatus: number | null; lastErrorCode: string | null; at: string;
  },
): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE webhook_deliveries
     SET status = ?, next_attempt_at = ?, last_status = ?,
         last_error_code = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ? AND status = 'sending'`,
  ).run(patch.status, patch.nextAttemptAt, patch.lastStatus,
    patch.lastErrorCode, patch.at, deliveryId, tenantId);
}

/** Mark a delivery dead without an attempt (gate refusal). */
export async function refuseDelivery(
  tenantId: string, deliveryId: string, errorCode: string, at: string,
): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE webhook_deliveries
     SET status = 'dead_letter', last_error_code = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ?
       AND status IN ('pending', 'failed_retry')`,
  ).run(errorCode, at, deliveryId, tenantId);
}

/** Exact dead-letter count for the tenant (not the bounded list). */
export async function countDeadLetters(tenantId: string): Promise<number> {
  const found = row<{ n: number }>(await (await getDb()).prepare(
    `SELECT COUNT(*) AS n FROM webhook_deliveries
     WHERE tenant_id = ? AND status = 'dead_letter'`,
  ).get(tenantId));
  return Number(found?.n ?? 0);
}

export type WebhookAuditAction =
  | "endpoint_created" | "endpoint_enabled" | "endpoint_disabled"
  | "endpoint_rotated" | "delivery_succeeded" | "delivery_failed"
  | "delivery_dead_letter" | "delivery_refused";

type WebhookAuditInput = {
  tenantId: string;
  subjectKind: "endpoint" | "delivery";
  subjectId: string;
  action: WebhookAuditAction;
  actorId: string;
  detail: string;
  at: string;
};

/**
 * Append-only audit; detail is status/version/hash-prefix only.
 *
 * seq is a single GLOBAL sequence and migration 050 gives it no
 * UNIQUE index, so allocating it as MAX(seq)+1 in one
 * unserialised statement races on Postgres: two concurrent
 * appends — routinely for different endpoints/deliveries and
 * tenants — read the same MAX under READ COMMITTED and land
 * duplicate seq. Allocation is serialised itself, the
 * agent-audit precedent: one transaction locks the subject row
 * FOR UPDATE under the tenant predicate, then takes the
 * constant-key advisory xact lock that serialises every
 * allocator, then reads MAX and inserts under both locks. Lock
 * order is subject-then-allocator: same-subject appends queue
 * on the subject first, different-subject appends only on the
 * allocator, and an ambient caller already holding the subject
 * row re-enters its own lock — no cycle. SQLite needs no lock
 * clauses: BEGIN IMMEDIATE serialises writers, and
 * lockOperationId is a no-op there (and on pg-mem).
 *
 * The subject lock is also the tenant check this append used to
 * lack: an entry naming another tenant's endpoint/delivery (or
 * a ghost) is refused with TENANT_MISMATCH, the automation
 * precedent. Every caller appends only after the subject row
 * exists under its own tenant (insertEndpoint, the atomic
 * rotate/enable updates, and the delivery finish/refuse
 * writes — all in the same transaction as the append,
 * service-side), so no honest
 * path changes. No UNIQUE(seq)
 * migration: it would fail to build over any duplicate seq the
 * race already wrote; the locks prevent new duplicates.
 *
 * Joins a caller's ambient transaction when one is active (the
 * allocator lock then holds until the caller commits),
 * otherwise opens its own.
 */
export async function appendWebhookAudit(
  input: WebhookAuditInput,
): Promise<void> {
  if (hasAmbientTransaction()) {
    return appendWebhookAuditOn(await getDb(), input);
  }
  return withTransaction((tx) => appendWebhookAuditOn(tx, input));
}

async function appendWebhookAuditOn(
  tx: DbAdapter,
  input: WebhookAuditInput,
): Promise<void> {
  // Whitelist, never interpolation of caller input: an unknown
  // subject kind names no subject of this tenant.
  const subjectTable = {
    endpoint: "webhook_endpoints",
    delivery: "webhook_deliveries",
  }[input.subjectKind] as string | undefined;
  const lock = tx.kind === "pg" ? " FOR UPDATE" : "";
  const subject = subjectTable
    ? row<{ id: string }>(
        await tx.prepare(
          `SELECT id FROM ${subjectTable}
           WHERE tenant_id = ? AND id = ?${lock}`,
        ).get(input.tenantId, input.subjectId),
      )
    : undefined;
  if (!subject) {
    throw new AutomationError(
      "TENANT_MISMATCH", "audit entry names no subject of this tenant");
  }
  // Constant key: every allocator queues on the same advisory
  // lock, so the MAX read below always sees the previous append
  // committed. A hash collision with a door operation id only
  // serialises two unrelated transactions briefly.
  await lockOperationId(tx, "webhook-audit-seq");
  const prev = row<{ seq: number | null }>(
    await tx.prepare(
      `SELECT MAX(seq) AS seq FROM webhook_audit_log`,
    ).get(),
  );
  await tx.prepare(
    `INSERT INTO webhook_audit_log
       (id, tenant_id, subject_kind, subject_id, action, actor_id,
        detail, created_at, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), input.tenantId, input.subjectKind, input.subjectId,
    input.action, input.actorId, input.detail, input.at,
    Number(prev?.seq ?? 0) + 1);
}
