/**
 * AI telemetry + budget-guard leaf (feature-boundaries row 7; was
 * the tail of section 5 of the ai index god module).
 * `countBudgetCall` lives here, not in the index (plan step 7a).
 */
import { getDb, nowIso, row } from "@/lib/db";
import { newId } from "@/lib/tokens";
import {
  WRITE_PROMPT_VERSION,
  aiBudgetGuardThreshold,
  type AiRefusalCode,
  type AiScope,
} from "@/lib/ai-types";

// ---------------------------------------------------------------------------
// Telemetry (migration 021, metadata only — never draft/prompt/response
// text, never guest/host identifiers in the clear, never tokens/codes).
// A telemetry failure must never fail the draft itself.
// ---------------------------------------------------------------------------

export interface AiTelemetry {
  stage: string;
  scope: AiScope;
  eventId: string | null;
  /**
   * `draft` = a validated draft streamed to done; `answer` = a
   * completed non-draft answer (the panel's `notYet` line — never a
   * refusal code); `refusal` = a content refusal (R-1X/R-1G/R-EMPTY/
   * R-INJ/PICK_EVENT); `partial` = an aborted stream, or a stream
   * whose terminal validation failed after deltas were delivered
   * (D-SH10 — the server cannot distinguish a Stop tap from a panel
   * close or a scope-change navigation over a bare aborted fetch, so
   * every aborted stream logs `partial`; `stopped` is reserved for a
   * future explicit stop signal); `error` = a stream that failed
   * before any delta was delivered; `proposal` = a validated
   * creation proposal streamed to done (event creation); `create`
   * = the confirm tap that created the event (POST /api/ai/create
   * — not an AI call, but the telemetry row is the creation's
   * receipt, event_id set). R-CF/R-DEMO/R-SIGNIN/R-GOTO-NEW are
   * creation-branch refusals (the creation gate, not the writing
   * classifier).
   */
  action: "draft" | "refusal" | "error" | "partial" | "stopped" | "answer" | "proposal" | "create";
  refusalCode?: AiRefusalCode | "R-2X" | "R-2H" | "R-2W" | "R-QUOTA" | "R-MODEL" | "R-LANG" | "PICK_EVENT" | "R-CF" | "R-DEMO" | "R-SIGNIN" | "R-GOTO-NEW" | null;
  model: string;
  /** Prompt version for the row — "write-v1" unless the caller
   * says otherwise (the create row says "create-v1"). */
  promptVersion?: string;
  inputChars: number;
  outputChars: number;
  sourcesCount: number;
  latencyMs: number;
}

export async function writeAiTelemetry(t: AiTelemetry): Promise<void> {
  try {
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO ai_requests (id, stage, scope_kind, scope_hash, event_id, action, refusal_code, model, prompt_version, input_chars, output_chars, sources_count, latency_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        newId(),
        t.stage,
        t.scope.kind,
        t.scope.scopeHash,
        t.eventId,
        t.action,
        t.refusalCode ?? null,
        t.model,
        t.promptVersion ?? WRITE_PROMPT_VERSION,
        t.inputChars,
        t.outputChars,
        t.sourcesCount,
        t.latencyMs,
        nowIso(),
      );
  } catch {
    // Telemetry is best-effort — never fail a draft on its account.
  }
}

export function scopeKindForTelemetry(scope: AiScope): string {
  return scope.kind;
}

// ---------------------------------------------------------------------------
// Per-project daily budget guard (brief §4c, D-AI2). One counter row
// per UTC day in rate_limit_counters: `aiBudgetDaily:<yyyy-mm-dd>`.
// Trips at 90% of AI_DAILY_BUDGET_RPD (450 at the default 500).
// Stage 1 never sheds host drafting — the guard only marks the
// response degraded, and the operator-visible count increments.
// ---------------------------------------------------------------------------

export function budgetCounterKey(date = new Date()): string {
  return `aiBudgetDaily:${date.toISOString().slice(0, 10)}`;
}

function utcDayStartMs(date = new Date()): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export async function budgetGuardTripped(): Promise<boolean> {
  try {
    const db = await getDb();
    const r = row<{ count: number; window_start: number }>(
      await db
        .prepare(`SELECT count, window_start FROM rate_limit_counters WHERE key = ?`)
        .get(budgetCounterKey()),
    );
    if (!r) return false;
    if (Number(r.window_start) < utcDayStartMs()) return false;
    return Number(r.count) >= aiBudgetGuardThreshold();
  } catch {
    // Fail closed: an unreadable counter must shed the sheddable
    // classes (guest Q&A, org-query phrasing, vision) rather than
    // burn the shared pool blind. Host drafting is never shed
    // (D-AI2), so drafting only sees the degraded mark.
    return true;
  }
}

/** Increment once per Gemini API call (stage 1: once per draft). */
export async function countBudgetCall(): Promise<void> {
  try {
    const db = await getDb();
    const now = Date.now();
    const dayStart = utcDayStartMs();
    await db
      .prepare(
        `INSERT INTO rate_limit_counters (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limit_counters.window_start < ? THEN 1 ELSE rate_limit_counters.count + 1 END,
         window_start = CASE WHEN rate_limit_counters.window_start < ? THEN ? ELSE rate_limit_counters.window_start END`,
      )
      .run(budgetCounterKey(), dayStart, dayStart, dayStart, now);
  } catch {
    // Best-effort — a missed count must never block drafting.
  }
}
