/**
 * Worker contract — one bounded sweep, callable by a future
 * scheduler. There is deliberately NO route, cron entry or secret
 * handling in this slice: scheduling (and its authentication)
 * belongs to the slice that wires it, and nothing here may be
 * reached from a guest/door surface.
 *
 * Contract:
 * - Flag OFF: returns `{ status: "disabled", ...zeros }` without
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
 * - The port remains the only exit and still cannot send: it
 *   creates organizer tasks, message drafts or tool proposals
 *   through existing domain paths, deduping by idempotency key.
 *   Per-tenant rate/cost caps and dead-letter organizer UI are
 *   required before any flag flip (docs/agent-automation-events.md).
 */
import { agentAutomationEnabled } from "./agent-events-catalog";
import {
  AUTOMATION_BATCH_LIMIT, AutomationEngine,
} from "./agent-events-engine";
import { DbAutomationStore } from "./agent-events-store-db";
import type { AutomationStore } from "./agent-events-store";
import type { AutomationActionPort } from "./agent-events-types";

export interface AutomationWorkerOptions {
  port: AutomationActionPort;
  env?: Record<string, string | undefined>;
  /** Tests / explicit adapter; default is the durable DB store. */
  store?: AutomationStore;
  now?: () => Date;
  /** Sweep bound, clamped to AUTOMATION_BATCH_LIMIT. */
  batchLimit?: number;
  /** Claim lease before a dispatching/running row is recovered. */
  leaseMs?: number;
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
    store, port: opts.port, env: opts.env, now: opts.now,
  });
  const recovered = await engine.recoverStale(opts.leaseMs);
  const { dispatched, executed, held } = await engine.processDue(
    opts.batchLimit ?? AUTOMATION_BATCH_LIMIT);
  const dead = await store.listDeadLetters();
  return {
    status: "ran", recovered, dispatched, executed, held,
    deadLetters: dead.outbox.length + dead.runs.length,
  };
}
