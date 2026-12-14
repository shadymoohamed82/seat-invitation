/**
 * Access feature — reconciliation counts + staged flip readiness
 * (slice 5).
 *
 * The coordinator's proof before any flag flip, and the dry-run
 * report the live checklist reads: counts only (events, passes,
 * accounts — never a guest name, token, code or party size),
 * derived from the tables at read time so the numbers cannot
 * drift from truth (DDIA: derived state over stored counters).
 *
 * Flip readiness encodes the locked sequence as machinery, not
 * advice: off → shadow → enforce-publish → enforce, one stage
 * at a time (STAGE_SKIPPED refuses a jump); rollback to off or
 * shadow is always ready from any stage. An enforcing target is
 * forbidden before the grandfather backfill is complete and
 * recorded (BACKFILL_INCOMPLETE / BACKFILL_NOT_RECORDED) and
 * before the operator passkey gate verifies
 * (OPERATOR_PASSKEY_NOT_VERIFIED — slice 4 refuses password
 * step-up in any enforcing stage, so flipping first would lock
 * the operator surface; passkey verification lands with the
 * Better Auth round and is attested by the coordinator until
 * then, never faked here). Everything else that deserves eyes
 * before a flip is a named warning, not a silent pass.
 */
import { getDb, rows, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import {
  ACCESS_LOCK_STAGES,
  publishGateEnforced,
  type AccessLockMode,
} from "@/lib/shared/access-mode";
import { recordedBackfillCutoff } from "@/lib/shared/access-backfill";

export interface AccessReconciliation {
  generatedAt: string;
  /** Cutoff the pre-cutoff counts were judged against. */
  cutoff: string;
  cutoffSource: "input" | "recorded" | "now";
  eventsTotal: number;
  demoPresent: boolean;
  eventsPublished: number;
  eventsUnpublished: number;
  eventsCancelled: number;
  preCutoffEvents: number;
  /** Pre-cutoff events that would read as drafts/unentitled
   *  under enforce (published_at NULL or no attached pass).
   *  Must be 0 before any enforcing stage. */
  preCutoffUncovered: number;
  /** Unpublished events created after the cutoff: legitimate
   *  new-regime drafts. */
  postCutoffUnpublished: number;
  passesTotal: number;
  passesAttached: number;
  passesAvailable: number;
  passesByStatus: Record<string, number>;
  passesBySource: Record<string, number>;
  grandfatheredPasses: number;
  demoPasses: number;
  backfillAuditRows: number;
  lastBackfillAt: string | null;
  recordedCutoff: string | null;
  /** Published events whose attached pass entitles nothing for
   *  the host (missing/revoked/refunded/expired): guests stay
   *  protected, export stops — eyeball before flipping. */
  publishedUnentitled: number;
  /** Published events over their pass cap (admit-and-reconcile
   *  debt, slice 3). */
  eventsOverCap: number;
  accountsTotal: number;
  operatorAccounts: number;
  accountsWithDrafts: number;
  /** Accounts holding more than one unpublished draft: their
   *  next create refuses DRAFT_LIMIT at full enforce until a
   *  draft publishes. */
  accountsOverDraftLimit: number;
}

interface EventCountRow {
  id: string;
  owner_account_id: string | null;
  created_at: string;
  published_at: string | null;
  cancelled_at: string | null;
  pass_status: string | null;
  guest_cap: number | string | null;
  billable: number | string | null;
}

function tally(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of values) out[value] = (out[value] ?? 0) + 1;
  return out;
}

async function eventRows(db: DbAdapter): Promise<EventCountRow[]> {
  return rows<EventCountRow>(
    await db
      .prepare(
        `SELECT e.id, e.owner_account_id, e.created_at, e.published_at,
                e.cancelled_at, p.status AS pass_status,
                p.guest_cap AS guest_cap, COALESCE(g.billable, 0) AS billable
         FROM events e
         LEFT JOIN event_passes p ON p.attached_event_id = e.id
         LEFT JOIN (
           SELECT event_id, SUM(party_size) AS billable
           FROM guests WHERE status != 'DECLINED' GROUP BY event_id
         ) g ON g.event_id = e.id`,
      )
      .all(),
  );
}

/** Counts-only reconciliation. Cutoff defaults to the recorded
 *  first-backfill cutoff, else now. */
export async function reconcileAccessState(
  input: { cutoff?: string | Date; now?: Date } = {},
): Promise<AccessReconciliation> {
  const db = await getDb();
  const now = input.now ?? new Date();
  const recordedCutoff = await recordedBackfillCutoff(db);
  const requested = input.cutoff !== undefined ? new Date(input.cutoff) : null;
  if (requested !== null && !Number.isFinite(requested.getTime())) {
    throw new Error("Invalid cutoff: must be a valid ISO timestamp.");
  }
  const cutoff = requested !== null
    ? requested.toISOString()
    : (recordedCutoff ?? now.toISOString());
  const cutoffSource = input.cutoff !== undefined
    ? "input" as const
    : recordedCutoff !== null ? "recorded" as const : "now" as const;
  const cutoffMs = Date.parse(cutoff);

  const events = await eventRows(db);
  const passes = rows<{ status: string; source: string; attached_event_id: string | null }>(
    await db
      .prepare(`SELECT status, source, attached_event_id FROM event_passes`)
      .all(),
  );
  const audit = rows<{ created_at: string }>(
    await db
      .prepare(
        `SELECT created_at FROM access_audit_log
         WHERE action = 'grandfather_backfill' ORDER BY created_at ASC`,
      )
      .all(),
  );
  const accounts = rows<{ is_operator: number }>(
    await db.prepare(`SELECT is_operator FROM host_accounts`).all(),
  );

  const entitled = (status: string | null) =>
    status === "active" || status === "consumed";
  const preCutoff = events.filter((e) => Date.parse(e.created_at) <= cutoffMs);
  const draftsByAccount = new Map<string, number>();
  for (const event of events) {
    if (event.owner_account_id && !event.published_at && event.id !== DEMO_EVENT_ID) {
      draftsByAccount.set(
        event.owner_account_id,
        (draftsByAccount.get(event.owner_account_id) ?? 0) + 1,
      );
    }
  }

  return {
    generatedAt: now.toISOString(),
    cutoff,
    cutoffSource,
    eventsTotal: events.length,
    demoPresent: events.some((e) => e.id === DEMO_EVENT_ID),
    eventsPublished: events.filter((e) => e.published_at !== null).length,
    eventsUnpublished: events.filter((e) => e.published_at === null).length,
    eventsCancelled: events.filter((e) => e.cancelled_at !== null).length,
    preCutoffEvents: preCutoff.length,
    preCutoffUncovered: preCutoff.filter(
      (e) => e.published_at === null || e.pass_status === null,
    ).length,
    postCutoffUnpublished: events.filter(
      (e) => Date.parse(e.created_at) > cutoffMs && e.published_at === null,
    ).length,
    passesTotal: passes.length,
    passesAttached: passes.filter((p) => p.attached_event_id !== null).length,
    passesAvailable: passes.filter((p) => p.status === "available").length,
    passesByStatus: tally(passes.map((p) => p.status)),
    passesBySource: tally(passes.map((p) => p.source)),
    grandfatheredPasses: passes.filter((p) => p.source === "grandfathered").length,
    demoPasses: passes.filter((p) => p.source === "demo").length,
    backfillAuditRows: audit.length,
    lastBackfillAt: audit.length ? audit[audit.length - 1].created_at : null,
    recordedCutoff,
    publishedUnentitled: events.filter(
      (e) => e.published_at !== null && !entitled(e.pass_status) &&
        e.id !== DEMO_EVENT_ID,
    ).length,
    eventsOverCap: events.filter(
      (e) => e.published_at !== null && e.guest_cap !== null &&
        Number(e.billable ?? 0) > Number(e.guest_cap),
    ).length,
    accountsTotal: accounts.length,
    operatorAccounts: accounts.filter((a) => Number(a.is_operator) === 1).length,
    accountsWithDrafts: draftsByAccount.size,
    accountsOverDraftLimit: [...draftsByAccount.values()].filter((n) => n > 1).length,
  };
}

export type FlipBlockerCode =
  | "STAGE_SKIPPED"
  | "BACKFILL_INCOMPLETE"
  | "BACKFILL_NOT_RECORDED"
  | "OPERATOR_PASSKEY_NOT_VERIFIED"
  | "NO_OPERATOR_ACCOUNT";

export type FlipWarningCode =
  | "SHADOW_NOISE_BEFORE_BACKFILL"
  | "PUBLISHED_UNENTITLED"
  | "EVENTS_OVER_CAP"
  | "ACCOUNTS_OVER_DRAFT_LIMIT";

export interface FlipFinding<Code extends string> {
  code: Code;
  detail: string;
}

export interface FlipReadiness {
  currentMode: AccessLockMode;
  target: AccessLockMode;
  ready: boolean;
  blockers: FlipFinding<FlipBlockerCode>[];
  warnings: FlipFinding<FlipWarningCode>[];
}

/**
 * May the lock move from currentMode to target? Pure verdict over
 * a reconciliation snapshot. `passkeyVerified` is the
 * coordinator's attestation that operator passkey step-up
 * verifies for real (Better Auth round) — until then it must be
 * passed false, and every enforcing target refuses.
 */
export function evaluateFlipReadiness(input: {
  currentMode: AccessLockMode;
  target: AccessLockMode;
  passkeyVerified: boolean;
  reconciliation: AccessReconciliation;
}): FlipReadiness {
  const { currentMode, target, reconciliation: rec } = input;
  const blockers: FlipFinding<FlipBlockerCode>[] = [];
  const warnings: FlipFinding<FlipWarningCode>[] = [];
  const from = ACCESS_LOCK_STAGES.indexOf(currentMode);
  const to = ACCESS_LOCK_STAGES.indexOf(target);

  if (to > from + 1) {
    blockers.push({
      code: "STAGE_SKIPPED",
      detail:
        `Flip one stage at a time (${ACCESS_LOCK_STAGES.join(" → ")}); ` +
        `${currentMode} → ${target} skips a stage.`,
    });
  }
  if (target === "shadow" && rec.preCutoffUncovered > 0) {
    warnings.push({
      code: "SHADOW_NOISE_BEFORE_BACKFILL",
      detail:
        `${rec.preCutoffUncovered} pre-cutoff event(s) not yet grandfathered: ` +
        `shadow will log would-blocks for healthy existing nights. ` +
        `Run the backfill alongside/before shadow, or read create logs only.`,
    });
  }
  if (publishGateEnforced(target)) {
    if (rec.preCutoffUncovered > 0) {
      blockers.push({
        code: "BACKFILL_INCOMPLETE",
        detail:
          `${rec.preCutoffUncovered} pre-cutoff event(s) uncovered ` +
          `(cutoff ${rec.cutoff}): enforce would read existing nights as drafts.`,
      });
    }
    if (rec.backfillAuditRows === 0) {
      blockers.push({
        code: "BACKFILL_NOT_RECORDED",
        detail:
          "No grandfather_backfill summary in the audit log: run the " +
          "backfill execution (even a zero-insert run) so the flip has a record.",
      });
    }
    if (!input.passkeyVerified) {
      blockers.push({
        code: "OPERATOR_PASSKEY_NOT_VERIFIED",
        detail:
          "Operator passkey step-up does not verify yet; password step-up " +
          "is refused in any enforcing stage (slice 4 go-live gate). " +
          "Flip only after the passkey round verifies for real.",
      });
    }
    if (rec.operatorAccounts === 0) {
      // Blocker, not warning: passkeyVerified attests a ceremony on
      // an operator account, so zero operators + attestation is a
      // contradiction — and enforcing with nobody able to grant or
      // revoke passes locks the money surface, not just slows it.
      blockers.push({
        code: "NO_OPERATOR_ACCOUNT",
        detail:
          "No account carries is_operator: nobody can grant passes " +
          "once the lock enforces. Set it by direct DB action first.",
      });
    }
    if (rec.publishedUnentitled > 0) {
      warnings.push({
        code: "PUBLISHED_UNENTITLED",
        detail:
          `${rec.publishedUnentitled} published event(s) unentitled for the host ` +
          `(guests protected, export blocked). Eyeball the operator ledger.`,
      });
    }
    if (rec.eventsOverCap > 0) {
      warnings.push({
        code: "EVENTS_OVER_CAP",
        detail:
          `${rec.eventsOverCap} published event(s) over cap ` +
          `(admit-and-reconcile debt).`,
      });
    }
  }
  if (target === "enforce" && rec.accountsOverDraftLimit > 0) {
    warnings.push({
      code: "ACCOUNTS_OVER_DRAFT_LIMIT",
      detail:
        `${rec.accountsOverDraftLimit} account(s) hold more than one draft: ` +
        `their next create refuses DRAFT_LIMIT until a draft publishes.`,
    });
  }
  return { currentMode, target, ready: blockers.length === 0, blockers, warnings };
}

/** Human-readable counts report for the coordinator checklist.
 *  Counts only — safe to paste into a report. */
export function formatReconciliationReport(
  rec: AccessReconciliation,
  readiness?: FlipReadiness,
): string {
  const lines = [
    `Access reconciliation ${rec.generatedAt}`,
    `cutoff: ${rec.cutoff} (${rec.cutoffSource})`,
    `events: ${rec.eventsTotal} total, ${rec.eventsPublished} published, ` +
      `${rec.eventsUnpublished} unpublished, ${rec.eventsCancelled} cancelled, ` +
      `demo ${rec.demoPresent ? "present" : "absent"}`,
    `pre-cutoff events: ${rec.preCutoffEvents}, pre-cutoff uncovered: ${rec.preCutoffUncovered}`,
    `post-cutoff unpublished drafts: ${rec.postCutoffUnpublished}`,
    `passes: ${rec.passesTotal} total, ${rec.passesAttached} attached, ` +
      `${rec.passesAvailable} available, ${rec.grandfatheredPasses} grandfathered, ` +
      `${rec.demoPasses} demo`,
    `passes by status: ${JSON.stringify(rec.passesByStatus)}`,
    `passes by source: ${JSON.stringify(rec.passesBySource)}`,
    `backfill audit rows: ${rec.backfillAuditRows}, last: ${rec.lastBackfillAt ?? "never"}, ` +
      `recorded cutoff: ${rec.recordedCutoff ?? "none"}`,
    `published unentitled: ${rec.publishedUnentitled}, events over cap: ${rec.eventsOverCap}`,
    `accounts: ${rec.accountsTotal} total, ${rec.operatorAccounts} operator, ` +
      `${rec.accountsWithDrafts} with drafts, ${rec.accountsOverDraftLimit} over draft limit`,
  ];
  if (readiness) {
    lines.push(
      `flip ${readiness.currentMode} → ${readiness.target}: ` +
        (readiness.ready ? "READY" : "NOT READY"),
    );
    for (const blocker of readiness.blockers) {
      lines.push(`  BLOCKER ${blocker.code}: ${blocker.detail}`);
    }
    for (const warning of readiness.warnings) {
      lines.push(`  warning ${warning.code}: ${warning.detail}`);
    }
  }
  return lines.join("\n");
}
