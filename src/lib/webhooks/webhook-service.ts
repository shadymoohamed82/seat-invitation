/**
 * Webhook delivery service (S5b) — endpoint management and the
 * one approved-body attempt path.
 *
 * The law, end to end: an endpoint plus a `webhook_delivery`
 * rule only ever produce automation runs that wait in the
 * approval queue (the action kind always requires approval).
 * When a human approves, the exact body hash is pinned on the
 * delivery row. The worker sweep then makes ONE attempt per run
 * claim: rebuild the body deterministically from the outbox
 * record (ids/counts only), re-validate through
 * `webhookDeliveryDecision` (endpoint enabled, endpoint safe,
 * approval bound to the pinned hash and fresh within 24h), and
 * only then send via the resolve-and-pin sender. Any refusal
 * dead-letters visibly and the fetcher is never called. There is
 * no standing auto-fire subscription anywhere in this path.
 *
 * Server-only: imports the database through the store.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  getDb, hasAmbientTransaction, lockOperationId, row, withTransaction,
  type DbAdapter,
} from "../db";
import {
  buildWebhookBody, validateWebhookEndpoint, webhookBindingHash,
  webhookDeliveryDecision,
} from "../ops-webhooks";
import { AutomationError } from "../automation/agent-events-types";
import { backoffMs } from "../automation/agent-events-rules";
import { deriveWebhookSecret, webhookMasterKey } from "./webhook-secret";
import {
  sendWebhookOnce, type WebhookFetcher, type WebhookResolver,
} from "./webhook-sender";
import {
  appendWebhookAudit, claimDelivery, countDeadLetters, countEndpoints,
  ensureDelivery, finishDelivery,
  getDeliveryByRun, getEndpoint, insertEndpoint, listDeliveries,
  listEndpoints, refuseDelivery, rotateEndpointSecret, setEndpointEnabled,
  type WebhookDelivery, type WebhookEndpoint,
} from "./webhook-store";

export interface WebhookDeps {
  env?: Record<string, string | undefined>;
  now?: () => Date;
  resolver?: WebhookResolver;
  fetcher?: WebhookFetcher;
}

const MAX_ENDPOINTS = 5;
const CLAIM_LEASE_MS = 2 * 60 * 1000;
const nowOf = (deps: WebhookDeps) => (deps.now ?? (() => new Date()))();

function requireMaster(deps: WebhookDeps): string {
  const master = webhookMasterKey(deps.env ?? process.env);
  if (!master) {
    throw new AutomationError(
      "ACTION_FORBIDDEN",
      "webhook delivery is not configured on this server", false);
  }
  return master;
}

/**
 * One transaction for an endpoint mutation AND its audit append.
 * Split across two transactions, an append failure after the
 * write committed left the mutation landed but unaudited — a
 * rotation burned a version whose secret was never handed back —
 * and concurrent rotations could append out of version order.
 * Inside one transaction they land together, in order, or not
 * at all. Joins a caller's ambient transaction like
 * appendWebhookAudit does, otherwise opens its own; every store
 * call inside reads the tx adapter through getDb().
 *
 * Lock order, every endpoint path, no exceptions:
 *   1. tenant create advisory lock (create only, taken first)
 *   2. endpoint row lock (the atomic UPDATE, or the audit
 *      append's subject SELECT ... FOR UPDATE — same row,
 *      re-entrant for the holder)
 *   3. webhook-audit-seq allocator advisory lock (inside the
 *      append, always last)
 * No cycle: the allocator's holder only inserts the audit row
 * and commits, never reaching back for 1 or 2, so a create
 * holding 1 while waiting on 3 blocks only same-tenant creates
 * (the serialisation the cap needs), and a rotate/enable
 * holding 2 while waiting on 3 blocks only same-endpoint
 * mutations. Delivery outcomes (finish/refuse) ride the same
 * helper: outcome write + audit append in one transaction,
 * delivery-row lock (the conditional UPDATE, or the append's
 * subject SELECT ... FOR UPDATE — same row, re-entrant) then
 * 3, the same shape. The send itself never holds a
 * transaction: claim commits, the fetcher runs outside, and
 * only the outcome lands through here — an audit failure rolls
 * the finish back to the claimed `sending` row (reclaimable
 * after its lease) instead of a succeeded/dead-lettered
 * delivery with no audit row. SQLite needs no advisory locks:
 * BEGIN IMMEDIATE serialises the whole transaction, and
 * lockOperationId is a no-op there (and on pg-mem).
 */
async function withEndpointMutation<T>(
  fn: (tx: DbAdapter) => Promise<T>,
): Promise<T> {
  if (hasAmbientTransaction()) return fn(await getDb());
  return withTransaction(fn);
}

export async function createWebhookEndpoint(
  accountId: string, url: string, deps: WebhookDeps = {},
): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  const verdict = validateWebhookEndpoint(url);
  if (!verdict.ok) {
    throw new AutomationError(
      "RULE_INVALID", `endpoint refused: ${verdict.reason}`);
  }
  const master = requireMaster(deps);
  const at = nowOf(deps).toISOString();
  const endpoint: WebhookEndpoint = {
    id: `whe_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
    tenantId: accountId, url: verdict.url, enabled: true,
    secretVersion: 1, createdBy: accountId,
    createdAt: at, updatedAt: at, disabledAt: null,
  };
  await withEndpointMutation(async (tx) => {
    // The cap is count-then-insert: only atomic serialised per
    // tenant. List-then-insert let concurrent creates all read
    // under the cap and all insert past it. The advisory xact
    // lock queues same-tenant creates (a hash collision with
    // another tenant or a door operation id only serialises
    // briefly; colliding with the audit allocator key is
    // re-entrant in the same transaction). The count runs after
    // the lock, so on Postgres it sees every create that
    // committed before releasing it. No UNIQUE can express a
    // cap, and locking existing endpoint rows cannot serialise
    // the zero-row case — hence the tenant lock, no migration.
    await lockOperationId(tx, `webhook-endpoint-create:${accountId}`);
    if ((await countEndpoints(accountId)) >= MAX_ENDPOINTS) {
      throw new AutomationError(
        "RULE_INVALID", `at most ${MAX_ENDPOINTS} endpoints per account`);
    }
    await insertEndpoint(endpoint);
    await appendWebhookAudit({
      tenantId: accountId, subjectKind: "endpoint", subjectId: endpoint.id,
      action: "endpoint_created", actorId: accountId,
      detail: "version=1", at,
    });
  });
  // Shown once: derived, never stored, never listed again.
  return { endpoint, secret: deriveWebhookSecret(master, endpoint.id, 1) };
}

export async function setWebhookEndpointEnabled(
  accountId: string, endpointId: string, enabled: boolean,
  deps: WebhookDeps = {},
): Promise<WebhookEndpoint> {
  // Disabling is the kill switch: always allowed, even with no
  // master key configured. Enabling fails closed without one.
  // The write itself is one atomic column update (store): no
  // snapshot is read first, so it cannot un-rotate a secret a
  // concurrent rotation just landed, and a foreign id updates
  // no row and reads as not found. Update + audit share one
  // transaction (withEndpointMutation): the kill switch never
  // lands unaudited, and audit order matches landing order.
  if (enabled) requireMaster(deps);
  const at = nowOf(deps).toISOString();
  return withEndpointMutation(async () => {
    const endpoint = await setEndpointEnabled(
      accountId, endpointId, enabled, at);
    if (!endpoint) {
      throw new AutomationError("RUN_NOT_FOUND", "endpoint not found");
    }
    await appendWebhookAudit({
      tenantId: accountId, subjectKind: "endpoint", subjectId: endpoint.id,
      action: enabled ? "endpoint_enabled" : "endpoint_disabled",
      actorId: accountId, detail: `enabled=${enabled}`, at,
    });
    return endpoint;
  });
}

export async function rotateWebhookEndpoint(
  accountId: string, endpointId: string, deps: WebhookDeps = {},
): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
  const master = requireMaster(deps);
  const at = nowOf(deps).toISOString();
  // Atomic increment in the store: the returned row carries the
  // version THIS rotation landed, so concurrent rotations each
  // hand back a distinct secret and the oldest is pushed out of
  // the candidate window; enabled/disabled_at are never touched,
  // so a rotation cannot resurrect a disabled endpoint. Update +
  // audit share one transaction (withEndpointMutation): an
  // append failure rolls the version back instead of burning a
  // secret nobody was handed, and because the row lock is held
  // until commit, audit seq order is version order.
  const endpoint = await withEndpointMutation(async () => {
    const rotated = await rotateEndpointSecret(accountId, endpointId, at);
    if (!rotated) {
      throw new AutomationError("RUN_NOT_FOUND", "endpoint not found");
    }
    await appendWebhookAudit({
      tenantId: accountId, subjectKind: "endpoint", subjectId: rotated.id,
      action: "endpoint_rotated", actorId: accountId,
      detail: `version=${rotated.secretVersion}`, at,
    });
    return rotated;
  });
  return {
    endpoint,
    secret: deriveWebhookSecret(master, endpoint.id, endpoint.secretVersion),
  };
}

export { listDeliveries as listWebhookDeliveries };
export { listEndpoints as listWebhookEndpoints };

export interface WebhookOverview {
  /** False = no master key on this server; feature fails closed. */
  configured: boolean;
  endpoints: {
    id: string; url: string; enabled: boolean;
    secretVersion: number; createdAt: string;
  }[];
  deliveries: {
    id: string; endpointId: string; eventType: string;
    status: string; attempts: number; lastStatus: number | null;
    createdAt: string;
  }[];
  deadLetters: number;
}

export async function webhookOverview(
  accountId: string, deps: WebhookDeps = {},
): Promise<WebhookOverview> {
  const [endpoints, deliveries, deadLetters] = await Promise.all([
    listEndpoints(accountId), listDeliveries(accountId),
    countDeadLetters(accountId),
  ]);
  return {
    configured: webhookMasterKey(deps.env ?? process.env) !== null,
    endpoints: endpoints.map((e) => ({
      id: e.id, url: e.url, enabled: e.enabled,
      secretVersion: e.secretVersion, createdAt: e.createdAt,
    })),
    deliveries: deliveries.map((d) => ({
      id: d.id, endpointId: d.endpointId, eventType: d.eventType,
      status: d.status, attempts: d.attempts,
      lastStatus: d.lastStatus, createdAt: d.createdAt,
    })),
    deadLetters,
  };
}

type Row = Record<string, unknown>;

interface RunContext {
  run: Row;
  endpointId: string;
  body: string;
  deliveryId: string;
}

/** Deterministic delivery id: stable across retries and replays. */
export function webhookDeliveryId(
  tenantId: string, runId: string, endpointId: string,
): string {
  const hash = createHash("sha256")
    .update(`${tenantId}:${runId}:${endpointId}`).digest("hex");
  return `whd_${hash.slice(0, 32)}`;
}

async function loadRunContext(
  tenantId: string, runId: string,
): Promise<RunContext> {
  const db = await getDb();
  const run = row<Row>(await db.prepare(
    `SELECT * FROM automation_runs WHERE id = ? AND tenant_id = ?`,
  ).get(runId, tenantId));
  if (!run) throw new AutomationError("RUN_NOT_FOUND", "run not found", false);
  const action = JSON.parse(String(run.action_json)) as {
    kind?: string; endpointId?: string;
  };
  if (action.kind !== "webhook_delivery" || !action.endpointId) {
    throw new AutomationError(
      "ACTION_PERMANENT", "run is not a webhook delivery", false);
  }
  const outbox = row<Row>(await db.prepare(
    `SELECT * FROM automation_outbox WHERE id = ? AND tenant_id = ?`,
  ).get(String(run.outbox_id), tenantId));
  if (!outbox) {
    throw new AutomationError(
      "ACTION_PERMANENT", "event record is gone", false);
  }
  const deliveryId = webhookDeliveryId(tenantId, runId, action.endpointId);
  let body: string;
  try {
    body = buildWebhookBody({
      id: deliveryId,
      type: String(outbox.event_type),
      createdAt: String(outbox.occurred_at),
      occasionId: outbox.occasion_id == null
        ? null : String(outbox.occasion_id),
      data: JSON.parse(String(outbox.payload_json)) as
        Record<string, string | number | boolean>,
    });
  } catch {
    // PII-shaped or malformed payload: refused end-to-end, the
    // body is never built, let alone sent.
    throw new AutomationError(
      "ACTION_PERMANENT", "payload may not leave in a webhook", false);
  }
  return { run, endpointId: action.endpointId, body, deliveryId };
}

function pendingDelivery(
  tenantId: string, ctx: RunContext, at: string,
): WebhookDelivery {
  return {
    id: ctx.deliveryId, tenantId, endpointId: ctx.endpointId,
    runId: String(ctx.run.id),
    occasionId: ctx.run.occasion_id == null
      ? null : String(ctx.run.occasion_id),
    eventType: String(ctx.run.event_type),
    bodyHash: webhookBindingHash(ctx.body),
    status: "pending", attempts: 0, nextAttemptAt: at,
    lastStatus: null, lastErrorCode: null,
    approvedBy: ctx.run.approval_decided_by == null
      ? null : String(ctx.run.approval_decided_by),
    approvedAt: ctx.run.approval_decided_at == null
      ? null : String(ctx.run.approval_decided_at),
    createdAt: at, updatedAt: at,
  };
}

/**
 * Pin the exact approved body hash at approval time. Called by
 * the organizer service right after a human approves a webhook
 * run, before the sweep: what was approved is what may leave,
 * and any later change to the event record refuses as mismatch.
 */
export async function pinApprovedWebhookDelivery(
  accountId: string, runId: string, deps: WebhookDeps = {},
): Promise<WebhookDelivery> {
  const ctx = await loadRunContext(accountId, runId);
  return ensureDelivery(
    pendingDelivery(accountId, ctx, nowOf(deps).toISOString()));
}

async function refuse(
  tenantId: string, delivery: WebhookDelivery,
  errorCode: string, at: string,
): Promise<never> {
  await withEndpointMutation(async () => {
    await refuseDelivery(tenantId, delivery.id, errorCode, at);
    await appendWebhookAudit({
      tenantId, subjectKind: "delivery", subjectId: delivery.id,
      action: "delivery_refused", actorId: "automation-engine",
      detail: `code=${errorCode} hash=${delivery.bodyHash.slice(0, 12)}`, at,
    });
  });
  throw new AutomationError(
    "ACTION_PERMANENT", `delivery refused: ${errorCode}`, false);
}

/**
 * The action-port exit for `webhook_delivery`: one attempt per
 * run claim, gate re-validated at attempt time, idempotent on
 * replay after success. Throws AutomationError for the engine's
 * retry/dead-letter policy; returns the delivery ref on success.
 */
export async function executeWebhookDelivery(
  ctx: {
    tenantId: string; occasionId: string | null; runId: string;
    idempotencyKey: string; eventType: string;
  },
  endpointId: string,
  deps: WebhookDeps = {},
): Promise<{ ref: string }> {
  const at = nowOf(deps).toISOString();
  const endpoint = await getEndpoint(ctx.tenantId, endpointId);
  if (!endpoint) {
    throw new AutomationError(
      "ACTION_PERMANENT", "endpoint not found for this account", false);
  }
  let runCtx: RunContext;
  try {
    runCtx = await loadRunContext(ctx.tenantId, ctx.runId);
  } catch (err) {
    // Record the refusal visibly even when no body may be built.
    const deliveryId = webhookDeliveryId(ctx.tenantId, ctx.runId, endpointId);
    const existing = await getDeliveryByRun(ctx.tenantId, ctx.runId, endpointId);
    if (existing?.status === "succeeded") return { ref: `webhook:${existing.id}` };
    const delivery = existing ?? await ensureDelivery({
      id: deliveryId, tenantId: ctx.tenantId, endpointId,
      runId: ctx.runId, occasionId: ctx.occasionId,
      eventType: ctx.eventType,
      bodyHash: webhookBindingHash(`refused:${ctx.runId}`),
      status: "pending", attempts: 0, nextAttemptAt: at,
      lastStatus: null, lastErrorCode: null,
      approvedBy: null, approvedAt: null, createdAt: at, updatedAt: at,
    });
    return refuse(ctx.tenantId, delivery, "payload_refused", at);
  }
  const delivery = await ensureDelivery(
    pendingDelivery(ctx.tenantId, runCtx, at));
  if (delivery.status === "succeeded") {
    return { ref: `webhook:${delivery.id}` }; // replay sends nothing
  }
  if (delivery.status === "dead_letter") {
    throw new AutomationError(
      "ACTION_PERMANENT", "delivery already dead-lettered", false);
  }
  const master = webhookMasterKey(deps.env ?? process.env);
  if (!master) return refuse(ctx.tenantId, delivery, "master_key_missing", at);
  const decision = webhookDeliveryDecision({
    enabled: endpoint.enabled,
    endpointUrl: endpoint.url,
    body: runCtx.body,
    nowMs: nowOf(deps).getTime(),
    approval: runCtx.run.approval_decision === "approved"
      && runCtx.run.approval_decided_by && runCtx.run.approval_decided_at
      ? {
          approvedBy: String(runCtx.run.approval_decided_by),
          approvedAtMs: Date.parse(String(runCtx.run.approval_decided_at)),
          // The pinned hash: approval fits this exact body only.
          bindingHash: delivery.bodyHash,
        }
      : undefined,
  });
  if (!decision.allowed) return refuse(ctx.tenantId, delivery, decision.reason, at);

  if (!await claimDelivery(ctx.tenantId, delivery.id, at, CLAIM_LEASE_MS)) {
    const current = await getDeliveryByRun(ctx.tenantId, ctx.runId, endpointId);
    if (current?.status === "succeeded") return { ref: `webhook:${current.id}` };
    throw new AutomationError(
      "ACTION_FAILED", "delivery attempt already in progress", true);
  }
  const attempts = delivery.attempts + 1;
  const outcome = await sendWebhookOnce({
    url: endpoint.url, body: runCtx.body,
    secret: deriveWebhookSecret(master, endpoint.id, endpoint.secretVersion),
    deliveryId: delivery.id, nowMs: nowOf(deps).getTime(),
    resolver: deps.resolver, fetcher: deps.fetcher,
  });
  const doneAt = nowOf(deps).toISOString();
  const maxAttempts = Number(runCtx.run.max_attempts ?? 3);
  if (outcome.outcome === "succeeded") {
    await withEndpointMutation(async () => {
      await finishDelivery(ctx.tenantId, delivery.id, {
        status: "succeeded", nextAttemptAt: null,
        lastStatus: outcome.status, lastErrorCode: null, at: doneAt,
      });
      await appendWebhookAudit({
        tenantId: ctx.tenantId, subjectKind: "delivery",
        subjectId: delivery.id, action: "delivery_succeeded",
        actorId: "automation-engine",
        detail: `attempt=${attempts} status=${outcome.status}`, at: doneAt,
      });
    });
    return { ref: `webhook:${delivery.id}` };
  }
  const exhausted = outcome.outcome === "permanent" || attempts >= maxAttempts;
  await withEndpointMutation(async () => {
    await finishDelivery(ctx.tenantId, delivery.id, {
      status: exhausted ? "dead_letter" : "failed_retry",
      nextAttemptAt: exhausted ? null : new Date(
        nowOf(deps).getTime()
          + backoffMs(Number(runCtx.run.backoff_base_ms ?? 60_000), attempts),
      ).toISOString(),
      lastStatus: outcome.status, lastErrorCode: outcome.errorCode, at: doneAt,
    });
    await appendWebhookAudit({
      tenantId: ctx.tenantId, subjectKind: "delivery",
      subjectId: delivery.id,
      action: exhausted ? "delivery_dead_letter" : "delivery_failed",
      actorId: "automation-engine",
      detail: `attempt=${attempts} status=${outcome.status ?? "none"}`
        + ` code=${outcome.errorCode}`,
      at: doneAt,
    });
  });
  throw new AutomationError(
    outcome.outcome === "permanent" ? "ACTION_PERMANENT" : "ACTION_FAILED",
    `delivery ${outcome.errorCode}`, outcome.outcome !== "permanent");
}
