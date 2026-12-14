/**
 * Access feature — grandfather backfill EXECUTION (slice 5;
 * shape defined slice 0 in backfill-plan.ts).
 *
 * Nobody is locked out of a live night (locked 2026-12-12): every
 * event that exists at the cutoff receives a grandfathered pass
 * (demo → source='demo', cap = max(billable, 1000), no expiry)
 * and published_at = created_at, so flipping the lock can never
 * read a healthy existing night as a draft. Foreign events are
 * grandfathered identically and otherwise left alone — the
 * backfill is never a reason to inspect them; it reads counts
 * and ids only, never guest rows beyond the billable sum.
 *
 * Safety shape (DDIA: one transaction, idempotency keys, derived
 * truth over counters):
 * - Dry-run is the default posture of the CLI and writes nothing;
 *   the plan is slice 0's pure planGrandfatherBackfill over a
 *   fresh snapshot, so dry-run counts predict execution exactly.
 * - Execution re-snapshots INSIDE one transaction and inserts
 *   with ON CONFLICT DO NOTHING on the two uniques that make the
 *   grant idempotent (attached_event_id, (source, source_ref) =
 *   'grandfather:<eventId>'): re-runs and concurrent runs insert
 *   each pass exactly once, on SQLite and Postgres alike.
 * - published_at is stamped conditionally (WHERE published_at IS
 *   NULL): an event published normally keeps its real stamp.
 * - Cutoff discipline: only events created at/before the cutoff
 *   are grandfathered. The first execution records its cutoff in
 *   the summary audit row; a re-run asking for a LATER cutoff is
 *   refused by name (CUTOFF_AFTER_FIRST_BACKFILL) so new drafts
 *   can never be grandfathered by quietly moving the line — the
 *   override is explicit (allowLaterCutoff) and audited.
 * - Enforce-before-backfill is structurally refused: executing
 *   while any enforcing stage is on answers
 *   LOCK_ALREADY_ENFORCING and writes nothing. The rescue path
 *   for a mistaken flip is rollback (flag off/shadow), backfill,
 *   then flip again in stage order. Dry-run reads in any mode.
 * - Audit: one grandfather_pass_granted row per inserted pass
 *   plus one grandfather_backfill summary row, same transaction
 *   as the passes. Ids/counts/cap only — never secrets, tokens,
 *   PINs, codes or guest data.
 */
import { randomUUID } from "node:crypto";
import { getDb, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { publishGateEnforced } from "@/lib/shared/access-mode";
import {
  planGrandfatherBackfill,
  recordedBackfillCutoff,
  type BackfillEventInput,
  type BackfillPassRow,
} from "@/lib/shared/access-backfill";

export { recordedBackfillCutoff };

export type BackfillErrorCode =
  | "LOCK_ALREADY_ENFORCING"
  | "CUTOFF_AFTER_FIRST_BACKFILL"
  | "INVALID_CUTOFF";

export interface BackfillReport {
  dryRun: boolean;
  /** ISO cutoff: events created at/before it are grandfathered. */
  cutoff: string;
  planned: number;
  inserted: number;
  stampedPublished: number;
  /** Pre-cutoff events skipped because a pass is already attached
   *  (published normally, or a previous backfill run). */
  skippedAttached: number;
  /** Events created after the cutoff — new-regime drafts, never
   *  grandfathered by this run. */
  excludedAfterCutoff: number;
  demoPlanned: number;
  activePlanned: number;
  consumedPlanned: number;
  /** Dry-run only: the refusal execution WOULD hit right now
   *  (enforcing stage on, or cutoff after the first recorded
   *  backfill without the override), so a dry-run can never
   *  predict a success execution would refuse. Null when
   *  execution would proceed, and on executed runs. */
  wouldRefuse: { code: BackfillErrorCode; message: string } | null;
}

export type BackfillResult =
  | ({ ok: true } & BackfillReport)
  | { ok: false; code: BackfillErrorCode; message: string };

export interface BackfillInput {
  /** Default false at this API; the CLI defaults to dry-run and
   *  demands an explicit confirm flag to execute. */
  dryRun?: boolean;
  /** Events created at/before this instant are grandfathered.
   *  Default: now (everything that exists at execution). Record
   *  the value the first run prints and reuse it on re-runs. */
  cutoff?: string | Date;
  now?: Date;
  /** Explicit coordinator override for a later cutoff than the
   *  first recorded backfill. Audited in the summary row. */
  allowLaterCutoff?: boolean;
}

interface SnapshotRow {
  id: string;
  owner_account_id: string | null;
  created_at: string;
  date: string;
  published_at: string | null;
  pass_id: string | null;
  billable: number | string | null;
}

/** Every event with its attached pass (if any) and billable seat
 *  count. One query, counts only — no guest row is ever read. */
async function snapshot(db: DbAdapter): Promise<SnapshotRow[]> {
  return rows<SnapshotRow>(
    await db
      .prepare(
        `SELECT e.id, e.owner_account_id, e.created_at, e.date,
                e.published_at, p.id AS pass_id,
                COALESCE(g.billable, 0) AS billable
         FROM events e
         LEFT JOIN event_passes p ON p.attached_event_id = e.id
         LEFT JOIN (
           SELECT event_id, SUM(party_size) AS billable
           FROM guests WHERE status != 'DECLINED' GROUP BY event_id
         ) g ON g.event_id = e.id
         ORDER BY e.created_at ASC, e.id ASC`,
      )
      .all(),
  );
}

function parseCutoff(input: BackfillInput, now: Date): string | null {
  if (input.cutoff === undefined) return now.toISOString();
  const at = input.cutoff instanceof Date ? input.cutoff : new Date(input.cutoff);
  return Number.isFinite(at.getTime()) ? at.toISOString() : null;
}

interface PlannedRun {
  report: Omit<BackfillReport, "inserted" | "stampedPublished">;
  passes: BackfillPassRow[];
}

function planRun(events: SnapshotRow[], cutoff: string, now: Date): PlannedRun {
  const cutoffMs = Date.parse(cutoff);
  const inputs: BackfillEventInput[] = [];
  let excludedAfterCutoff = 0;
  for (const event of events) {
    if (Date.parse(event.created_at) > cutoffMs) {
      excludedAfterCutoff++;
      continue;
    }
    inputs.push({
      id: event.id,
      ownerAccountId: event.owner_account_id,
      createdAt: event.created_at,
      date: event.date,
      billableGuests: Number(event.billable ?? 0),
      hasAttachedPass: event.pass_id !== null,
    });
  }
  const plan = planGrandfatherBackfill(inputs, now);
  return {
    passes: plan.passes,
    report: {
      dryRun: false,
      cutoff,
      planned: plan.passes.length,
      skippedAttached: plan.skippedEventIds.length,
      excludedAfterCutoff,
      demoPlanned: plan.passes.filter((p) => p.source === "demo").length,
      activePlanned: plan.passes.filter((p) => p.status === "active").length,
      consumedPlanned: plan.passes.filter((p) => p.status === "consumed").length,
      wouldRefuse: null,
    },
  };
}

async function insertPass(
  db: DbAdapter,
  pass: BackfillPassRow,
): Promise<{ passId: string; inserted: boolean; stamped: boolean }> {
  const passId = randomUUID();
  const inserted = await db
    .prepare(
      `INSERT INTO event_passes
         (id, account_id, attached_event_id, kind, subscription_ref,
          status, guest_cap, source, source_ref, price_minor, currency,
          granted_by, note, granted_at, expires_at, activated_at, consumed_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, NULL, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .run(
      passId, pass.accountId, pass.attachedEventId, pass.kind, pass.status,
      pass.guestCap, pass.source, pass.sourceRef,
      "Grandfathered at access-lock rollout (slice 5)",
      pass.grantedAt, pass.activatedAt, pass.consumedAt,
    );
  const stamped = await db
    .prepare(
      `UPDATE events SET published_at = ? WHERE id = ? AND published_at IS NULL`,
    )
    .run(pass.publishedAt, pass.attachedEventId);
  return { passId, inserted: inserted.changes === 1, stamped: stamped.changes === 1 };
}

async function auditPass(
  db: DbAdapter,
  pass: BackfillPassRow,
  passId: string,
  at: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO access_audit_log
         (id, actor_account_id, actor_kind, action, pass_id, event_id,
          target_account_id, after_json, reason, created_at)
       VALUES (?, NULL, 'system', 'grandfather_pass_granted', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(), passId, pass.attachedEventId, pass.accountId,
      JSON.stringify({
        source: pass.source, status: pass.status, guestCap: pass.guestCap,
        publishedAt: pass.publishedAt, demo: pass.attachedEventId === DEMO_EVENT_ID,
      }),
      "grandfather backfill (slice 5): existing night keeps working under the lock",
      at,
    );
}

async function executeInTransaction(
  db: DbAdapter,
  cutoff: string,
  now: Date,
  allowLaterCutoff: boolean,
): Promise<BackfillResult> {
  const recorded = await recordedBackfillCutoff(db);
  if (
    recorded !== null &&
    Date.parse(cutoff) > Date.parse(recorded) &&
    !allowLaterCutoff
  ) {
    return {
      ok: false,
      code: "CUTOFF_AFTER_FIRST_BACKFILL",
      message:
        `Cutoff ${cutoff} is later than the first recorded backfill cutoff ` +
        `${recorded}. Re-run with the recorded cutoff, or pass the explicit ` +
        `later-cutoff override as a coordinator decision.`,
    };
  }
  const planned = planRun(await snapshot(db), cutoff, now);
  const at = now.toISOString();
  let inserted = 0;
  let stampedPublished = 0;
  for (const pass of planned.passes) {
    const outcome = await insertPass(db, pass);
    if (outcome.stamped) stampedPublished++;
    if (outcome.inserted) {
      inserted++;
      await auditPass(db, pass, outcome.passId, at);
    }
  }
  const report: BackfillReport = {
    ...planned.report, dryRun: false, inserted, stampedPublished,
  };
  await db
    .prepare(
      `INSERT INTO access_audit_log
         (id, actor_account_id, actor_kind, action, after_json, reason, created_at)
       VALUES (?, NULL, 'system', 'grandfather_backfill', ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      JSON.stringify({ ...report, allowLaterCutoff }),
      "grandfather backfill summary (slice 5)",
      at,
    );
  return { ok: true, ...report };
}

/**
 * Plan (dry-run) or execute the grandfather backfill. Execution
 * is one transaction and idempotent; see the file header for the
 * cutoff and enforce-before-backfill refusals.
 */
export async function executeGrandfatherBackfill(
  input: BackfillInput = {},
): Promise<BackfillResult> {
  const now = input.now ?? new Date();
  const cutoff = parseCutoff(input, now);
  if (cutoff === null) {
    return {
      ok: false, code: "INVALID_CUTOFF",
      message: "Cutoff must be a valid ISO timestamp.",
    };
  }
  if (input.dryRun) {
    const db = await getDb();
    const planned = planRun(await snapshot(db), cutoff, now);
    // Surface the exact refusal execution would hit (same checks,
    // same order as the execute path) without writing anything:
    // a green dry-run must mean execution can proceed.
    let wouldRefuse: BackfillReport["wouldRefuse"] = null;
    if (publishGateEnforced()) {
      wouldRefuse = {
        code: "LOCK_ALREADY_ENFORCING",
        message:
          "The lock is already enforcing; backfill under enforce is refused. " +
          "Roll back to shadow/off, run the backfill, then flip in stage order.",
      };
    } else {
      const recorded = await recordedBackfillCutoff(db);
      if (
        recorded !== null &&
        Date.parse(cutoff) > Date.parse(recorded) &&
        input.allowLaterCutoff !== true
      ) {
        wouldRefuse = {
          code: "CUTOFF_AFTER_FIRST_BACKFILL",
          message:
            `Cutoff ${cutoff} is later than the first recorded backfill cutoff ` +
            `${recorded}. Re-run with the recorded cutoff, or pass the explicit ` +
            `later-cutoff override as a coordinator decision.`,
        };
      }
    }
    return {
      ok: true, ...planned.report, dryRun: true, inserted: 0,
      stampedPublished: 0, wouldRefuse,
    };
  }
  if (publishGateEnforced()) {
    return {
      ok: false,
      code: "LOCK_ALREADY_ENFORCING",
      message:
        "The lock is already enforcing; backfill under enforce is refused. " +
        "Roll back to shadow/off, run the backfill, then flip in stage order.",
    };
  }
  return withTransaction((db) =>
    executeInTransaction(db, cutoff, now, input.allowLaterCutoff === true),
  );
}
