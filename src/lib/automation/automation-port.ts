/**
 * Automation action port — the one exit from the automation core
 * into the product (S5, webhook delivery S5b). Four action
 * kinds, nothing else:
 *
 * - `organizer_task` / `draft_message` become one row in
 *   `automation_inbox` (migration 049): a task the organizer sees
 *   on /automation, or a draft reminder naming a template slug +
 *   channel. There is no recipient and no message body anywhere
 *   in this path, so nothing here can send — the organizer writes
 *   and sends the real message themselves, outside this system.
 * - `webhook_delivery` goes through the webhook service, which
 *   re-validates the exact-body human approval at attempt time
 *   before the resolve-and-pin sender may post ids/counts to the
 *   organizer's own endpoint. No approval, no send — ever.
 * - `propose_tool` goes through `proposeAgentTask`, the existing
 *   approval-gated proposer allowlist: it can only ever create a
 *   pending approval for an allowlisted write, under the agent
 *   runtime's own flag, permissions and business rules. No bypass.
 *
 * Safety properties:
 * - Ownership is re-verified at execution: when a run names an
 *   occasion, that event must still belong to the tenant account,
 *   else the run dead-letters permanently (this closes the
 *   event.created emit-before-owner-claim caveat — an inert row
 *   for an event the account never owned can never act).
 * - Idempotent: inbox inserts anchor on
 *   UNIQUE(tenant_id, idempotency_key); a replay after a crash
 *   returns the existing item, never a second task/draft.
 *   Proposals hash the run key into the proposer's key space,
 *   whose own idempotency anchor dedupes the same way.
 * - A proposer refusal (tool not allowlisted, event not owned,
 *   agent tools off) is permanent for this run: retrying cannot
 *   change an allowlist, so it dead-letters for a human to see
 *   instead of looping. Infrastructure errors stay retryable.
 *
 * Server-only: imports the database.
 */
import { createHash, randomUUID } from "node:crypto";
import { getDb, row, rows } from "../db";
import { proposeAgentTask } from "../agent-proposer";
import { AgentError } from "../agent-types";
import {
  AutomationError, type AutomationAction, type AutomationActionPort,
  type DomainEventType,
} from "./agent-events-types";
import {
  executeWebhookDelivery, type WebhookDeps,
} from "../webhooks/webhook-service";

export interface AutomationInboxItem {
  id: string;
  tenantId: string;
  occasionId: string | null;
  runId: string;
  eventType: DomainEventType;
  kind: "organizer_task" | "draft_message";
  detailSlug: string;
  priority: "low" | "normal" | "high" | null;
  channel: "whatsapp" | "email" | "sms" | null;
  status: "open" | "done" | "dismissed";
  createdAt: string;
  updatedAt: string;
}

type Row = Record<string, unknown>;
const itemFromRow = (r: Row): AutomationInboxItem => ({
  id: String(r.id), tenantId: String(r.tenant_id),
  occasionId: r.occasion_id == null ? null : String(r.occasion_id),
  runId: String(r.run_id),
  eventType: r.event_type as DomainEventType,
  kind: r.kind as AutomationInboxItem["kind"],
  detailSlug: String(r.detail_slug),
  priority: (r.priority as AutomationInboxItem["priority"]) ?? null,
  channel: (r.channel as AutomationInboxItem["channel"]) ?? null,
  status: r.status as AutomationInboxItem["status"],
  createdAt: String(r.created_at), updatedAt: String(r.updated_at),
});

async function assertOccasionOwned(
  tenantId: string, occasionId: string | null,
): Promise<void> {
  if (occasionId === null) return;
  const found = row<{ owner_account_id: string | null }>(
    await (await getDb())
      .prepare(`SELECT owner_account_id FROM events WHERE id = ?`)
      .get(occasionId),
  );
  if (!found || found.owner_account_id !== tenantId) {
    throw new AutomationError(
      "ACTION_PERMANENT",
      "occasion is not owned by this account", false);
  }
}

async function insertInbox(
  ctx: { tenantId: string; occasionId: string | null; runId: string;
    idempotencyKey: string; eventType: DomainEventType },
  kind: AutomationInboxItem["kind"], detailSlug: string,
  priority: AutomationInboxItem["priority"],
  channel: AutomationInboxItem["channel"],
  now: () => Date,
): Promise<{ ref: string }> {
  const db = await getDb();
  const existing = row<Row>(await db.prepare(
    `SELECT * FROM automation_inbox
     WHERE tenant_id = ? AND idempotency_key = ?`,
  ).get(ctx.tenantId, ctx.idempotencyKey));
  if (existing) return { ref: `inbox:${String(existing.id)}` };
  const at = now().toISOString();
  const id = randomUUID();
  try {
    await db.prepare(
      `INSERT INTO automation_inbox
         (id, tenant_id, occasion_id, run_id, event_type, kind,
          detail_slug, priority, channel, status, idempotency_key,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
    ).run(id, ctx.tenantId, ctx.occasionId, ctx.runId, ctx.eventType,
      kind, detailSlug, priority, channel, ctx.idempotencyKey, at, at);
  } catch (err) {
    // Concurrent replay won the UNIQUE anchor: return its item.
    const winner = row<Row>(await db.prepare(
      `SELECT * FROM automation_inbox
       WHERE tenant_id = ? AND idempotency_key = ?`,
    ).get(ctx.tenantId, ctx.idempotencyKey));
    if (winner) return { ref: `inbox:${String(winner.id)}` };
    throw err;
  }
  return { ref: `inbox:${id}` };
}

export function createAutomationPort(
  opts: { now?: () => Date; webhook?: WebhookDeps } = {},
): AutomationActionPort {
  const now = opts.now ?? (() => new Date());
  return {
    async execute(ctx, action: AutomationAction) {
      await assertOccasionOwned(ctx.tenantId, ctx.occasionId);
      switch (action.kind) {
        case "organizer_task":
          return insertInbox(ctx, action.kind, action.taskKind,
            action.priority, null, now);
        case "draft_message":
          return insertInbox(ctx, action.kind, action.templateId,
            null, action.channel, now);
        case "webhook_delivery":
          return executeWebhookDelivery(ctx, action.endpointId, {
            now, ...opts.webhook,
          });
        case "propose_tool": {
          // The proposer's key space is 1-128 safe characters;
          // hash the deterministic run key into it.
          const key = `auto-${createHash("sha256")
            .update(`${ctx.tenantId}:${ctx.idempotencyKey}`)
            .digest("hex").slice(0, 48)}`;
          try {
            const { proposal } = await proposeAgentTask(ctx.tenantId, {
              toolName: action.toolName, input: action.input,
              idempotencyKey: key,
            });
            return { ref: `agent-task:${proposal.taskId}` };
          } catch (err) {
            if (err instanceof AgentError) {
              throw new AutomationError(
                "ACTION_PERMANENT",
                `proposal refused: ${err.code}`, false);
            }
            throw err;
          }
        }
        default:
          throw new AutomationError(
            "ACTION_FORBIDDEN", "action kind is not automatable", false);
      }
    },
  };
}

/** This tenant's inbox, newest first, bounded. */
export async function listAutomationInbox(
  tenantId: string, limit = 50,
): Promise<AutomationInboxItem[]> {
  return rows<Row>(await (await getDb()).prepare(
    `SELECT * FROM automation_inbox WHERE tenant_id = ?
     ORDER BY created_at DESC, id DESC LIMIT ?`,
  ).all(tenantId, Math.max(0, Math.min(limit, 200)))).map(itemFromRow);
}

/** True open count for this tenant — the bounded inbox list
 *  must never cap the number the organizer is shown. */
export async function countAutomationInboxOpen(
  tenantId: string,
): Promise<number> {
  const found = row<{ n: number }>(await (await getDb()).prepare(
    `SELECT COUNT(*) AS n FROM automation_inbox
     WHERE tenant_id = ? AND status = 'open'`,
  ).get(tenantId));
  return Number(found?.n ?? 0);
}

/** Human triage of one inbox item; cross-tenant id = not found. */
export async function setAutomationInboxStatus(
  tenantId: string, itemId: string,
  status: "open" | "done" | "dismissed",
  now: () => Date = () => new Date(),
): Promise<AutomationInboxItem> {
  const db = await getDb();
  const { changes } = await db.prepare(
    `UPDATE automation_inbox SET status = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ?`,
  ).run(status, now().toISOString(), itemId, tenantId);
  if (changes !== 1) {
    throw new AutomationError("RUN_NOT_FOUND", "inbox item not found");
  }
  const found = row<Row>(await db.prepare(
    `SELECT * FROM automation_inbox WHERE id = ? AND tenant_id = ?`,
  ).get(itemId, tenantId));
  return itemFromRow(found!);
}
