/**
 * Access feature — support break-glass D8 (market-gaps2 slice B).
 *
 * The operator overview is aggregate-only and stays that way.
 * When a host reports a problem with THEIR night, support needs
 * one narrow, provable look — this module is that look, and
 * nothing wider:
 *
 * - One grant = one OWNED event, read-only aggregate counts
 *   (guests by status, check-ins, seats, meals). No guest names,
 *   phones, tokens or entry codes are selectable here.
 * - Granting needs the operator flag (re-checked in the
 *   transaction), a typed reason, and — at the route — CSRF +
 *   fresh step-up. Lifetime is capped at 60 minutes, never
 *   extendable: a longer look is a new grant with a new reason.
 * - Expiry and revocation are enforced at USE time, not just
 *   displayed. Revoke is immediate and reasoned.
 * - Every grant / use / revoke lands in BOTH trails: the
 *   operator trail (access_audit_log, with the reason) and the
 *   host-visible event trail (audit_log, generic detail — the
 *   host can see support looked, never the internal reason).
 * - The demo and unowned legacy events are refused: the demo is
 *   public by design, and a legacy event's path back is operator
 *   recovery, not a support peek. No impersonation exists here:
 *   the grant confers no host authority and mutates nothing.
 * - Nothing is sent automatically.
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { DEMO_EVENT_ID } from "@/lib/host-auth";

export const SUPPORT_GRANT_MAX_MINUTES = 60;
export const SUPPORT_GRANT_DEFAULT_MINUTES = 30;

export type SupportAccessErrorCode =
  | "OPERATOR_REQUIRED" | "REASON_REQUIRED" | "EVENT_NOT_FOUND"
  | "SUPPORT_EVENT_NOT_OWNED" | "SUPPORT_GRANT_NOT_FOUND"
  | "SUPPORT_GRANT_EXPIRED" | "SUPPORT_GRANT_REVOKED";

export interface SupportGrant {
  id: string; eventId: string; targetAccountId: string;
  scope: string; reason: string; grantedAt: string;
  expiresAt: string; revokedAt: string | null;
  lastUsedAt: string | null; useCount: number;
  state: "active" | "expired" | "revoked";
}

export interface SupportEventSummary {
  grantId: string; eventId: string; expiresAt: string;
  counts: {
    guests: number; confirmed: number; declined: number;
    pending: number; checkedIn: number; seatsBooked: number;
    seatsTotal: number;
  };
}

type Result<T> = ({ ok: true } & T) | { ok: false; code: SupportAccessErrorCode };

function cleanReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const clean = reason.trim().slice(0, 500);
  return clean.length >= 3 ? clean : null;
}

async function isOperator(db: DbAdapter, accountId: string): Promise<boolean> {
  const found = row<{ is_operator: number }>(
    await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`)
      .get(accountId),
  );
  return found?.is_operator === 1;
}

async function operatorAudit(
  db: DbAdapter, operatorId: string, action: string,
  eventId: string, targetAccountId: string, reason: string,
): Promise<void> {
  await db.prepare(
    `INSERT INTO access_audit_log
       (id, actor_account_id, actor_kind, action, pass_id, event_id,
        target_account_id, before_json, after_json, reason, created_at)
     VALUES (?, ?, 'operator', ?, NULL, ?, ?, NULL, NULL, ?, ?)`,
  ).run(randomUUID(), operatorId, action, eventId, targetAccountId,
    reason, nowIso());
}

/** Exactly the toGrant columns (lane A projection). */
const GRANT_COLUMNS =
  "id, event_id, target_account_id, scope, reason, granted_at, " +
  "expires_at, revoked_at, last_used_at, use_count";

function toGrant(r: Record<string, unknown>): SupportGrant {
  const revokedAt = (r.revoked_at as string | null) ?? null;
  const expiresAt = r.expires_at as string;
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    targetAccountId: r.target_account_id as string,
    scope: r.scope as string,
    reason: r.reason as string,
    grantedAt: r.granted_at as string,
    expiresAt,
    revokedAt,
    lastUsedAt: (r.last_used_at as string | null) ?? null,
    useCount: Number(r.use_count ?? 0),
    state: revokedAt ? "revoked"
      : new Date(expiresAt).getTime() <= Date.now() ? "expired" : "active",
  };
}

export async function grantSupportAccess(input: {
  operatorAccountId: string; eventId: string;
  reason: string; minutes?: number;
}): Promise<Result<{ grant: SupportGrant }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  if (input.eventId === DEMO_EVENT_ID) {
    return { ok: false, code: "SUPPORT_EVENT_NOT_OWNED" };
  }
  const minutes = Math.min(
    SUPPORT_GRANT_MAX_MINUTES,
    Math.max(1, Math.floor(input.minutes ?? SUPPORT_GRANT_DEFAULT_MINUTES)),
  );
  const grant: SupportGrant = {
    id: randomUUID(), eventId: input.eventId, targetAccountId: "",
    scope: "event_counts", reason, grantedAt: nowIso(),
    expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    revokedAt: null, lastUsedAt: null, useCount: 0, state: "active",
  };
  return withTransaction(async (tx) => {
    if (!(await isOperator(tx, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const event = row<{ owner_account_id: string | null }>(
      await tx.prepare(`SELECT owner_account_id FROM events WHERE id = ?`)
        .get(input.eventId),
    );
    if (!event) return { ok: false, code: "EVENT_NOT_FOUND" } as const;
    if (!event.owner_account_id) {
      return { ok: false, code: "SUPPORT_EVENT_NOT_OWNED" } as const;
    }
    grant.targetAccountId = event.owner_account_id;
    await tx.prepare(
      `INSERT INTO support_access_grants
         (id, operator_account_id, target_account_id, event_id, scope,
          reason, granted_at, expires_at)
       VALUES (?, ?, ?, ?, 'event_counts', ?, ?, ?)`,
    ).run(grant.id, input.operatorAccountId, grant.targetAccountId,
      grant.eventId, reason, grant.grantedAt, grant.expiresAt);
    await operatorAudit(tx, input.operatorAccountId,
      "support_access_granted", grant.eventId, grant.targetAccountId, reason);
    await recordAudit(grant.eventId, "support_access_granted", "system",
      "Support access was granted for this event for a short time.");
    return { ok: true, grant } as const;
  });
}

/** Use a grant: counts only, expiry/revoke enforced here, the
 *  use itself audited in both trails before counts return. */
export async function useSupportAccess(input: {
  operatorAccountId: string; grantId: string;
}): Promise<Result<{ summary: SupportEventSummary }>> {
  return withTransaction(async (tx) => {
    if (!(await isOperator(tx, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const found = row<Record<string, unknown>>(
      await tx.prepare(
        `SELECT ${GRANT_COLUMNS} FROM support_access_grants
          WHERE id = ? AND operator_account_id = ?`,
      ).get(input.grantId, input.operatorAccountId),
    );
    if (!found) return { ok: false, code: "SUPPORT_GRANT_NOT_FOUND" } as const;
    const grant = toGrant(found);
    if (grant.state === "revoked") {
      return { ok: false, code: "SUPPORT_GRANT_REVOKED" } as const;
    }
    if (grant.state === "expired") {
      return { ok: false, code: "SUPPORT_GRANT_EXPIRED" } as const;
    }
    const count = async (sql: string) => Number(row<{ n: number }>(
      await tx.prepare(sql).get(grant.eventId))?.n ?? 0);
    const summary: SupportEventSummary = {
      grantId: grant.id, eventId: grant.eventId, expiresAt: grant.expiresAt,
      counts: {
        guests: await count(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`),
        confirmed: await count(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND status = 'CONFIRMED'`),
        declined: await count(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND status = 'DECLINED'`),
        pending: await count(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND status = 'INVITED'`),
        checkedIn: await count(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND checked_in_at IS NOT NULL`),
        seatsBooked: await count(
          `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status = 'BOOKED'`),
        seatsTotal: await count(
          `SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`),
      },
    };
    await tx.prepare(
      `UPDATE support_access_grants
          SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?`,
    ).run(nowIso(), grant.id);
    await operatorAudit(tx, input.operatorAccountId,
      "support_access_used", grant.eventId, grant.targetAccountId, grant.reason);
    await recordAudit(grant.eventId, "support_access_used", "system",
      "Support viewed this event's counts under a time-bound grant.");
    return { ok: true, summary } as const;
  });
}

export async function revokeSupportAccess(input: {
  operatorAccountId: string; grantId: string; reason: string;
}): Promise<Result<{ grant: SupportGrant }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  return withTransaction(async (tx) => {
    if (!(await isOperator(tx, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const found = row<Record<string, unknown>>(
      await tx.prepare(
        `SELECT ${GRANT_COLUMNS} FROM support_access_grants
          WHERE id = ? AND operator_account_id = ?`,
      ).get(input.grantId, input.operatorAccountId),
    );
    if (!found) return { ok: false, code: "SUPPORT_GRANT_NOT_FOUND" } as const;
    const grant = toGrant(found);
    if (grant.state !== "revoked") {
      // CAS: only a live grant transitions; re-revoke is a no-op
      // success (idempotent), never a second audit lie.
      const done = await tx.prepare(
        `UPDATE support_access_grants
            SET revoked_at = ?, revoked_by_account_id = ?, revoke_reason = ?
          WHERE id = ? AND revoked_at IS NULL`,
      ).run(nowIso(), input.operatorAccountId, reason, grant.id);
      if (done.changes === 1) {
        await operatorAudit(tx, input.operatorAccountId,
          "support_access_revoked", grant.eventId, grant.targetAccountId, reason);
        await recordAudit(grant.eventId, "support_access_revoked", "system",
          "Support access for this event was ended.");
        grant.revokedAt = nowIso();
        grant.state = "revoked";
      }
    }
    return { ok: true, grant } as const;
  });
}

/** Recent grants for the operator surface (own grants only). */
export async function listSupportGrants(
  operatorAccountId: string,
): Promise<SupportGrant[]> {
  const found = rows<Record<string, unknown>>(
    await (await getDb()).prepare(
      `SELECT ${GRANT_COLUMNS} FROM support_access_grants
        WHERE operator_account_id = ? ORDER BY granted_at DESC LIMIT 50`,
    ).all(operatorAccountId),
  );
  return found.map(toGrant);
}
