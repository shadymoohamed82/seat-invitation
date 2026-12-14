/**
 * Access feature — grandfather backfill ROLLBACK (close-round
 * slice 3; plan in docs/flag-on-readiness.md).
 *
 * Primary rollback is always the flag: ACCESS_LOCK_MODE=off
 * restores today's product instantly and the grandfather rows sit
 * harmless. This module is the deeper, pre-enforce data rollback
 * for the case where the backfill itself must be undone (wrong
 * cutoff, aborted rollout): it removes ONLY passes the backfill
 * created (source grandfathered/demo with a grandfather:
 * source_ref) and un-stamps published_at only where the backfill
 * stamped it (published_at = created_at, its exact stamp; a real
 * publish stamp is never touched). Paid/manual/operator passes
 * are structurally out of reach of the WHERE clause.
 *
 * Safety shape mirrors backfill.ts: dry-run reads in any mode and
 * writes nothing; execution refuses while any enforcing stage is
 * on (flag rollback first, so no live night is ever un-entitled
 * under enforce); one transaction; idempotent (second run removes
 * 0); one summary audit row, counts only. The original
 * grandfather audit rows stay — the trail is append-only, and a
 * later re-backfill re-inserts cleanly via the same uniques.
 */
import { randomUUID } from "node:crypto";
import { getDb, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { publishGateEnforced } from "@/lib/shared/access-mode";

export interface BackfillRollbackReport {
  dryRun: boolean;
  planned: number;
  removed: number;
  unstampedPublished: number;
}

export type BackfillRollbackResult =
  | ({ ok: true } & BackfillRollbackReport)
  | { ok: false; code: "LOCK_ALREADY_ENFORCING"; message: string };

interface RollbackRow {
  pass_id: string;
  event_id: string;
  stamped: number;
}

async function plan(db: DbAdapter): Promise<RollbackRow[]> {
  return rows<RollbackRow>(
    await db
      .prepare(
        `SELECT p.id AS pass_id, p.attached_event_id AS event_id,
                CASE WHEN e.published_at IS NOT NULL
                      AND e.published_at = e.created_at THEN 1 ELSE 0 END AS stamped
         FROM event_passes p
         JOIN events e ON e.id = p.attached_event_id
         WHERE p.source IN ('grandfathered', 'demo')
           AND p.source_ref = 'grandfather:' || p.attached_event_id`,
      )
      .all(),
  );
}

/** Plan (dry-run) or execute the backfill data rollback. */
export async function rollbackGrandfatherBackfill(
  input: { dryRun?: boolean; now?: Date } = {},
): Promise<BackfillRollbackResult> {
  if (input.dryRun) {
    const planned = await plan(await getDb());
    return {
      ok: true, dryRun: true, planned: planned.length, removed: 0,
      unstampedPublished: planned.filter((r) => Number(r.stamped) === 1).length,
    };
  }
  if (publishGateEnforced()) {
    return {
      ok: false,
      code: "LOCK_ALREADY_ENFORCING",
      message:
        "The lock is enforcing; data rollback under enforce is refused. " +
        "Roll the flag back to shadow/off first, then roll back the data.",
    };
  }
  const at = (input.now ?? new Date()).toISOString();
  return withTransaction(async (db) => {
    const planned = await plan(db);
    let removed = 0;
    let unstampedPublished = 0;
    for (const row of planned) {
      const deleted = await db
        .prepare(
          `DELETE FROM event_passes WHERE id = ?
             AND source IN ('grandfathered', 'demo')
             AND source_ref = 'grandfather:' || attached_event_id`,
        )
        .run(row.pass_id);
      if (deleted.changes !== 1) continue;
      removed++;
      const unstamped = await db
        .prepare(
          `UPDATE events SET published_at = NULL
           WHERE id = ? AND published_at IS NOT NULL AND published_at = created_at`,
        )
        .run(row.event_id);
      if (unstamped.changes === 1) unstampedPublished++;
    }
    const report: BackfillRollbackReport = {
      dryRun: false, planned: planned.length, removed, unstampedPublished,
    };
    await db
      .prepare(
        `INSERT INTO access_audit_log
           (id, actor_account_id, actor_kind, action, after_json, reason, created_at)
         VALUES (?, NULL, 'system', 'grandfather_backfill_rollback', ?, ?, ?)`,
      )
      .run(
        randomUUID(), JSON.stringify(report),
        "grandfather backfill data rollback (close-round slice 3); flag rollback came first",
        at,
      );
    return { ok: true as const, ...report };
  });
}
