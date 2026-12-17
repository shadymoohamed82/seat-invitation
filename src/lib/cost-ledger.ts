/**
 * Cost ledger — real cost measurement, in-process and bounded.
 *
 * Records per-function and per-event cost units so the operator can
 * answer "what is this instance spending, where?" beside the counts
 * in metrics.ts (the operator route composes this summary into its
 * response; operator-gated GET /api/operator/metrics only — cost
 * never reaches guest/door). Server-only: node:crypto below, so
 * nothing client-reachable may import this module — metrics.ts
 * deliberately does not (logger chain, CI340).
 *
 * What is measured:
 * - AI calls: model, input/output tokens, estimated USD. The caller
 *   prices the call with estimateCostUsd (src/lib/agent-brain.ts,
 *   MODEL_COSTS table) and passes the result in. This module does
 *   NOT import agent-brain: metrics.ts is imported by logger.ts (the
 *   hot funnel) and agent-brain re-exports the registry/plan/design
 *   stack, so importing it here would couple logging to the agent
 *   stack and cycle the moment agent code records its own costs.
 *   A null USD (unknown model) stays visible as unpricedAiCalls —
 *   never silently folded into a priced $0.
 * - Deterministic ops: counted at zero model cost, so the
 *   deterministic-first ratio (free vs model) is measurable.
 * - Coarse resource units, caller-counted: db = queries,
 *   storage = KiB read/written, network = KiB transferred. Coarse
 *   by design — a relative smoke signal, not a meter.
 *
 * Privacy: guests are the organizer's; we do not know them. No
 * names, phones, codes, messages or payloads are accepted here.
 * Raw event ids are never retained: an event is keyed by a salted
 * SHA-256 truncation (per-instance random salt, so keys do not
 * correlate across instances and cannot be dictionary-matched
 * against known ids). Function/model labels are sanitised to the
 * same strict shape as metrics.ts.
 *
 * Honest limits, by design:
 * - Per-instance, reset on deploy/restart; serverless instances
 *   each count their own traffic. A smoke signal beside the logs,
 *   never a billing source; USD is an estimate from a static price
 *   table, and free-tier usage may actually cost $0.
 * - Cardinality-capped (functions/models/events) with an
 *   "__other__" overflow bucket: totals always stay exact, only
 *   the breakdown folds. Nothing is sent anywhere; no vendor.
 */
import { createHash, randomBytes } from "node:crypto";

export const COST_MAX_FUNCTIONS = 64;
export const COST_MAX_MODELS = 32;
export const COST_MAX_EVENTS = 128;
export const COST_TOP_EVENTS_DEFAULT = 10;

const OTHER = "__other__";
const LABEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export type ResourceKind = "db" | "storage" | "network";

export interface CostTotals {
  aiCalls: number;
  deterministicOps: number;
  unpricedAiCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  dbUnits: number;
  storageUnits: number;
  networkUnits: number;
}

export interface ModelCost {
  calls: number;
  unpricedCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
}

export interface EventCost extends CostTotals {
  /** Salted hash key (ev_<16 hex>) or "__other__"; never a raw id. */
  eventKey: string;
}

export interface CostSnapshot {
  /** Instance start (ISO); figures cover only the span since then. */
  startedAt: string;
  totals: CostTotals;
  byFunction: Record<string, CostTotals>;
  byModel: Record<string, ModelCost>;
  /** Highest estimated-USD events first (ties: more AI calls). */
  topEvents: EventCost[];
}

interface Ledger {
  startedAtMs: number;
  salt: string;
  totals: CostTotals;
  byFunction: Map<string, CostTotals>;
  byModel: Map<string, ModelCost>;
  byEvent: Map<string, CostTotals>;
}

function freshTotals(): CostTotals {
  return {
    aiCalls: 0, deterministicOps: 0, unpricedAiCalls: 0,
    inputTokens: 0, outputTokens: 0, estimatedUsd: 0,
    dbUnits: 0, storageUnits: 0, networkUnits: 0,
  };
}

function freshLedger(nowMs: number): Ledger {
  return {
    startedAtMs: nowMs,
    salt: randomBytes(16).toString("hex"),
    totals: freshTotals(),
    byFunction: new Map(), byModel: new Map(), byEvent: new Map(),
  };
}

let ledger: Ledger = freshLedger(Date.now());

function sanitiseLabel(label: string | undefined): string {
  return label !== undefined && LABEL_RE.test(label) ? label : OTHER;
}

/** Non-negative finite count, else 0 — bad input cannot poison totals. */
function cleanCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Valid priced USD, else null (= unpriced, counted visibly). */
function cleanUsd(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null;
}

function bucket<T>(
  map: Map<string, T>, key: string, cap: number, fresh: () => T,
): T {
  const resolved = map.has(key) || map.size < cap ? key : OTHER;
  let entry = map.get(resolved);
  if (entry === undefined) {
    entry = fresh();
    map.set(resolved, entry);
  }
  return entry;
}

/** Salted hash key for an event id; the raw id is never retained. */
function eventKey(eventId: string): string {
  const digest = createHash("sha256")
    .update(`${ledger.salt}:${eventId}`, "utf8").digest("hex");
  return `ev_${digest.slice(0, 16)}`;
}

function functionBucket(fn: string): CostTotals {
  return bucket(ledger.byFunction, sanitiseLabel(fn),
    COST_MAX_FUNCTIONS, freshTotals);
}

function eventBucket(eventId: string | undefined): CostTotals | null {
  if (eventId === undefined || eventId === "") return null;
  return bucket(ledger.byEvent, eventKey(eventId),
    COST_MAX_EVENTS, freshTotals);
}

/** Apply one cost delta to totals + function + (optional) event. */
function apply(
  fn: string, eventId: string | undefined,
  delta: (t: CostTotals) => void,
): void {
  delta(ledger.totals);
  delta(functionBucket(fn));
  const event = eventBucket(eventId);
  if (event !== null) delta(event);
}

export interface AiCallCost {
  /** Function label, e.g. "agent.plan" (sanitised; no PII). */
  fn: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** From estimateCostUsd; null = unknown model (unpriced). */
  estimatedUsd: number | null;
  eventId?: string;
}

/** Record one model call with its tokens and estimated USD. */
export function recordAiCall(call: AiCallCost): void {
  const input = cleanCount(call.inputTokens);
  const output = cleanCount(call.outputTokens);
  const usd = cleanUsd(call.estimatedUsd);
  apply(call.fn, call.eventId, (t) => {
    t.aiCalls += 1;
    t.inputTokens += input;
    t.outputTokens += output;
    if (usd === null) t.unpricedAiCalls += 1;
    else t.estimatedUsd += usd;
  });
  const model = bucket(ledger.byModel, sanitiseLabel(call.model),
    COST_MAX_MODELS, (): ModelCost => ({
      calls: 0, unpricedCalls: 0, inputTokens: 0,
      outputTokens: 0, estimatedUsd: 0,
    }));
  model.calls += 1;
  model.inputTokens += input;
  model.outputTokens += output;
  if (usd === null) model.unpricedCalls += 1;
  else model.estimatedUsd += usd;
}

/** Record one deterministic op: counted, zero model cost. */
export function recordDeterministicOp(op: {
  fn: string; eventId?: string;
}): void {
  apply(op.fn, op.eventId, (t) => { t.deterministicOps += 1; });
}

/** Record coarse resource units (db queries / storage KiB / network KiB). */
export function recordResourceUnits(input: {
  fn: string; kind: ResourceKind; units: number; eventId?: string;
}): void {
  const units = cleanCount(input.units);
  const field = input.kind === "db" ? "dbUnits"
    : input.kind === "storage" ? "storageUnits" : "networkUnits";
  apply(input.fn, input.eventId, (t) => { t[field] += units; });
}

function rounded(t: CostTotals): CostTotals {
  return { ...t, estimatedUsd: Math.round(t.estimatedUsd * 1e8) / 1e8 };
}

export function costSnapshot(
  topEvents: number = COST_TOP_EVENTS_DEFAULT,
): CostSnapshot {
  const limit = Number.isFinite(topEvents) && topEvents > 0
    ? Math.floor(topEvents) : COST_TOP_EVENTS_DEFAULT;
  const events: EventCost[] = [...ledger.byEvent.entries()]
    .map(([key, t]) => ({ eventKey: key, ...rounded(t) }))
    .sort((a, b) => b.estimatedUsd - a.estimatedUsd
      || b.aiCalls - a.aiCalls || b.deterministicOps - a.deterministicOps)
    .slice(0, limit);
  return {
    startedAt: new Date(ledger.startedAtMs).toISOString(),
    totals: rounded(ledger.totals),
    byFunction: Object.fromEntries(
      [...ledger.byFunction].map(([k, t]) => [k, rounded(t)])),
    byModel: Object.fromEntries([...ledger.byModel].map(([k, m]) => [k, {
      ...m, estimatedUsd: Math.round(m.estimatedUsd * 1e8) / 1e8,
    }])),
    topEvents: events,
  };
}

/** Test seam: reset the ledger (and its salt) and instance clock. */
export function resetCostLedgerForTests(nowMs: number = Date.now()): void {
  ledger = freshLedger(nowMs);
}
