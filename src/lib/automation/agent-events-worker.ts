/**
 * Worker — one bounded sweep (S5 scheduling: the organizer's own
 * sweep from /automation, plus a daily backstop riding the
 * existing demo-reset cron; no new cron entry, no secret handling
 * here, and nothing reachable from a guest/door surface).
 *
 * Contract:
 * - Flag explicitly OFF (rollback): returns
 *   `{ status: "disabled", ...zeros }` without
 *   touching the store or the action port, so a scheduler wired
 *   early is a harmless no-op and queued work simply waits.
 * - Flag ON: recover stale claims first (dispatching outbox +
 *   running runs past the lease), then one bounded processDue
 *   batch (claim -> evaluate -> execute). Every step is
 *   idempotent and claim-guarded, so overlapping sweeps from two
 *   instances divide the work instead of duplicating it, and a
 *   crash anywhere replays safely on the next sweep.
 * - The summary reports counts only (recovered / dispatched /
 *   executed / held for approval / dead letters now standing).
 *   Dead letters are surfaced, never silently retried: a human
 *   decides what happens to exhausted work.
 * - The port remains the only exit: it creates organizer tasks,
 *   message drafts or approval-gated tool proposals, and posts a
 *   webhook body only when a human approved that exact body
 *   within 24h (automation-port.ts), deduping by idempotency
 *   key. `tenantId` scopes a sweep to one organizer — their
 *   sweep can never process, recover or count another tenant's
 *   work; the unscoped sweep is the daily cron backstop only,
 *   bounded by the same batch limit.
 */
import { agentAutomationEnabled } from "./agent-events-catalog";
import {
  AUTOMATION_BATCH_LIMIT, AutomationEngine,
} from "./agent-events-engine";
import { DbAutomationStore } from "./agent-events-store-db";
import type { AutomationStore } from "./agent-events-store";
import type { AutomationActionPort } from "./agent-events-types";
import { createAutomationPort } from "./automation-port";
import { sweepProactiveReminders } from "./reminder-defaults";
import type { WebhookDeps } from "../webhooks/webhook-service";

export interface AutomationWorkerOptions {
  /** Default: the real inbox/proposer port. Tests inject fakes. */
  port?: AutomationActionPort;
  /** Scope the sweep to one organizer tenant. */
  tenantId?: string;
  env?: Record<string, string | undefined>;
  /** Tests / explicit adapter; default is the durable DB store. */
  store?: AutomationStore;
  now?: () => Date;
  /** Sweep bound, clamped to AUTOMATION_BATCH_LIMIT. */
  batchLimit?: number;
  /** Claim lease before a dispatching/running row is recovered. */
  leaseMs?: number;
  /** Webhook sender deps (tests inject resolver/fetcher). */
  webhook?: WebhookDeps;
  /**
   * Proactive reminder defaults sweep (seed + state-derived
   * reminder moments) before dispatch. Defaults on for the real
   * durable store; an injected store (unit tests) opts in
   * explicitly, since the state sweep reads the product database.
   */
  proactiveReminders?: boolean;
}

export interface AutomationWorkerSummary {
  status: "disabled" | "ran";
  recovered: number;
  dispatched: number;
  executed: number;
  held: number;
  /** Dead letters standing after the sweep (outbox + runs). */
  deadLetters: number;
}

const ZERO: AutomationWorkerSummary = {
  status: "disabled", recovered: 0, dispatched: 0, executed: 0,
  held: 0, deadLetters: 0,
};

export async function runAutomationWorkerOnce(
  opts: AutomationWorkerOptions,
): Promise<AutomationWorkerSummary> {
  if (!agentAutomationEnabled(opts.env)) return { ...ZERO };
  const store = opts.store ?? new DbAutomationStore();
  const engine = new AutomationEngine({
    store,
    port: opts.port ?? createAutomationPort({
      now: opts.now, webhook: opts.webhook,
    }),
    env: opts.env, now: opts.now,
  });
  if (opts.proactiveReminders ?? opts.store === undefined) {
    await sweepProactiveReminders({
      tenantId: opts.tenantId, env: opts.env, now: opts.now,
      store: opts.store,
      limit: opts.batchLimit ?? AUTOMATION_BATCH_LIMIT,
    });
  }
  const recovered = await engine.recoverStale(opts.leaseMs, opts.tenantId);
  const { dispatched, executed, held } = await engine.processDue(
    opts.batchLimit ?? AUTOMATION_BATCH_LIMIT, opts.tenantId);
  const dead = await store.listDeadLetters();
  const mine = (tenantId: string) =>
    opts.tenantId === undefined || tenantId === opts.tenantId;
  return {
    status: "ran", recovered, dispatched, executed, held,
    deadLetters: dead.outbox.filter((r) => mine(r.tenantId)).length
      + dead.runs.filter((r) => mine(r.tenantId)).length,
  };
}
