/**
 * Access feature — operator mutations + ledger/audit reads
 * (slice 4 + atlas W2-02, slice A §4/§5.4).
 *
 * Shady alone: every function here takes an operatorAccountId the
 * route resolved from a session whose account carries is_operator
 * (DB-set only, never a UI grant, no secret URL, no shared key).
 * This module re-checks the flag inside each mutation transaction
 * — a route bug cannot mint money — and every mutation requires a
 * typed reason and appends one access_audit_log row in the SAME
 * transaction as the pass change (DDIA: the audit log is the
 * ledger; the pass row is current truth; they commit together or
 * not at all).
 *
 * What the operator can never reach from here: guest rows. Reads
 * return accounts, passes, event names/dates and COUNTS only — no
 * guest name, token, entry code, party size or door data is ever
 * selected. Support access to client data stays D8's separate,
 * break-glass decision.
 *
 * Refund/revoke executes refundPolicy (terms approved
 * 2026-12-22) verbatim: full before publish and within 14 days
 * of paying while unsent; after sending, free postponement on
 * the same link/entitlement or 12-month credit on cancellation;
 * full on material platform failure. Guest protection after
 * invitations are live (links/door keep working —
 * evaluateAccess already answers ALLOWED_GUEST_PROTECTION for a
 * revoked/refunded published night); a consumed night is spent
 * and refuses unless the platform materially failed. This
 * surface holds no sent/payment facts, so unverified cases stay
 * operator_decision: the typed reason records what the operator
 * verified with the host. Nothing auto-refunds or auto-sends.
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { countBillableGuests } from "@/lib/shared/billable-guests";
import { isOperatorAccount } from "@/lib/shared/operator-flag";
import { refundPolicy, type RefundPolicy } from "@/lib/shared/refund-policy";
import type { PassStatus } from "./index";

export { isOperatorAccount };

export const PASS_SOURCES = [
  "manual", "fiverr", "comp", "grandfathered", "demo", "provider",
] as const;
export type PassSource = (typeof PASS_SOURCES)[number];

/** Unused-pass lifetime from grant (locked 2026-12-12: 12 months). */
export const PASS_EXPIRY_MS = 365 * 24 * 3600 * 1000;

export type OperatorErrorCode =
  | "OPERATOR_REQUIRED"
  | "REASON_REQUIRED"
  | "ACCOUNT_NOT_FOUND"
  | "PASS_NOT_FOUND"
  | "PASS_STATE_CONFLICT"
  | "VALIDATION_FAILED";

export interface OperatorPassView {
  id: string;
  accountId: string | null;
  accountEmail: string | null;
  attachedEventId: string | null;
  attachedEventName: string | null;
  kind: string;
  status: PassStatus;
  guestCap: number;
  source: string;
  sourceRef: string | null;
  priceMinor: number | null;
  currency: string | null;
  note: string | null;
  grantedAt: string;
  expiresAt: string | null;
  activatedAt: string | null;
  consumedAt: string | null;
}

export type OperatorResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: OperatorErrorCode };

interface PassRow {
  id: string;
  account_id: string | null;
  attached_event_id: string | null;
  kind: string;
  status: string;
  guest_cap: number;
  source: string;
  source_ref: string | null;
  price_minor: number | null;
  currency: string | null;
  note: string | null;
  granted_at: string;
  expires_at: string | null;
  activated_at: string | null;
  consumed_at: string | null;
  account_email?: string | null;
  event_name?: string | null;
}

const PASS_SELECT = `
  SELECT p.*, a.email AS account_email, e.name AS event_name
  FROM event_passes p
  LEFT JOIN host_accounts a ON a.id = p.account_id
  LEFT JOIN events e ON e.id = p.attached_event_id`;

function toView(r: PassRow): OperatorPassView {
  return {
    id: r.id, accountId: r.account_id, accountEmail: r.account_email ?? null,
    attachedEventId: r.attached_event_id, attachedEventName: r.event_name ?? null,
    kind: r.kind, status: r.status as PassStatus, guestCap: r.guest_cap,
    source: r.source, sourceRef: r.source_ref, priceMinor: r.price_minor,
    currency: r.currency, note: r.note, grantedAt: r.granted_at,
    expiresAt: r.expires_at, activatedAt: r.activated_at, consumedAt: r.consumed_at,
  };
}

async function passById(db: DbAdapter, passId: string): Promise<PassRow | undefined> {
  return row<PassRow>(await db.prepare(`${PASS_SELECT} WHERE p.id = ?`).get(passId));
}

function cleanReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const clean = reason.trim().slice(0, 500);
  return clean.length >= 3 ? clean : null;
}

async function audit(
  db: DbAdapter,
  entry: {
    actorAccountId: string; action: string; passId?: string | null;
    eventId?: string | null; targetAccountId?: string | null;
    before?: unknown; after?: unknown; reason: string;
  },
): Promise<void> {
  await db.prepare(
    `INSERT INTO access_audit_log
       (id, actor_account_id, actor_kind, action, pass_id, event_id,
        target_account_id, before_json, after_json, reason, created_at)
     VALUES (?, ?, 'operator', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(), entry.actorAccountId, entry.action,
    entry.passId ?? null, entry.eventId ?? null, entry.targetAccountId ?? null,
    entry.before === undefined ? null : JSON.stringify(entry.before),
    entry.after === undefined ? null : JSON.stringify(entry.after),
    entry.reason, nowIso(),
  );
}

/** Shared mutation preamble: operator flag re-checked in-tx. */
async function requireOperatorInTx(
  db: DbAdapter, operatorAccountId: string,
): Promise<boolean> {
  const found = row<{ is_operator: number }>(
    await db.prepare(`SELECT is_operator FROM host_accounts WHERE id = ?`).get(operatorAccountId),
  );
  return found?.is_operator === 1;
}

export interface GrantPassInput {
  operatorAccountId: string;
  targetAccountId: string;
  guestCap: number;
  source: string;
  sourceRef?: string | null;
  priceMinor?: number | null;
  currency?: string | null;
  note?: string | null;
  expiresAt?: string | null;
  reason: string;
}

/**
 * Grant one pass (the Fiverr/manual fulfilment tap; slice 6's
 * activation code and any future provider webhook call this same
 * shape). Idempotent on (source, source_ref): replaying a grant
 * answers the existing pass, mints nothing, audits nothing new.
 */
export async function grantPass(
  input: GrantPassInput,
): Promise<OperatorResult<{ pass: OperatorPassView; duplicate: boolean }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  if (!PASS_SOURCES.includes(input.source as PassSource)) return { ok: false, code: "VALIDATION_FAILED" };
  if (!Number.isInteger(input.guestCap) || input.guestCap < 1 || input.guestCap > 100000) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const sourceRef = input.sourceRef?.trim() ? input.sourceRef.trim().slice(0, 200) : null;
  try {
    return await withTransaction(async (db) => {
      if (!(await requireOperatorInTx(db, input.operatorAccountId))) {
        return { ok: false, code: "OPERATOR_REQUIRED" } as const;
      }
      const target = row<{ id: string }>(
        await db.prepare(`SELECT id FROM host_accounts WHERE id = ?`).get(input.targetAccountId),
      );
      if (!target) return { ok: false, code: "ACCOUNT_NOT_FOUND" } as const;
      if (sourceRef) {
        const existing = row<PassRow>(await db
          .prepare(`${PASS_SELECT} WHERE p.source = ? AND p.source_ref = ?`).get(input.source, sourceRef));
        if (existing) return { ok: true, pass: toView(existing), duplicate: true } as const;
      }
      const now = nowIso();
      const expiresAt = input.expiresAt ?? new Date(Date.now() + PASS_EXPIRY_MS).toISOString();
      const id = randomUUID();
      await db.prepare(
        `INSERT INTO event_passes
           (id, account_id, attached_event_id, kind, status, guest_cap, source,
            source_ref, price_minor, currency, granted_by, note, granted_at, expires_at)
         VALUES (?, ?, NULL, 'event_pass', 'available', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id, input.targetAccountId, input.guestCap, input.source, sourceRef,
        input.priceMinor ?? null, input.currency ?? null, input.operatorAccountId,
        input.note?.trim().slice(0, 500) || null, now, expiresAt,
      );
      await audit(db, {
        actorAccountId: input.operatorAccountId, action: "pass_granted",
        passId: id, targetAccountId: input.targetAccountId, reason,
        after: { guestCap: input.guestCap, source: input.source, sourceRef, expiresAt },
      });
        const created = await passById(db, id);
        return { ok: true, pass: toView(created as PassRow), duplicate: false } as const;
    });
  } catch (err) {
    // Concurrent replay: unique index refused the second mint;
    // that is the idempotent answer, not a 500.
    if (sourceRef) {
      const existing = row<PassRow>(await (await getDb())
        .prepare(`${PASS_SELECT} WHERE p.source = ? AND p.source_ref = ?`).get(input.source, sourceRef));
      if (existing) return { ok: true, pass: toView(existing), duplicate: true };
    }
    throw err;
  }
}

interface NightFacts {
  phase: "available" | "published" | "consumed" | "cancelled";
  confirmedGuests: number;
  checkedIn: boolean;
  invitationsOpened: boolean;
}

/** Counts only — the operator learns THAT guests hold invitations,
 *  never who they are. */
async function nightFacts(db: DbAdapter, pass: PassRow): Promise<NightFacts> {
  if (!pass.attached_event_id || pass.status === "available") {
    return { phase: "available", confirmedGuests: 0, checkedIn: false, invitationsOpened: false };
  }
  const event = row<{ published_at: string | null; cancelled_at: string | null }>(
    await db.prepare(`SELECT published_at, cancelled_at FROM events WHERE id = ?`)
      .get(pass.attached_event_id),
  );
  const counts = row<{ confirmed: number; opened: number; checked: number }>(
    await db.prepare(
      `SELECT
         SUM(CASE WHEN status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed,
         SUM(CASE WHEN status IN ('CONFIRMED', 'DECLINED') OR checked_in_at IS NOT NULL THEN 1 ELSE 0 END) AS opened,
         (SELECT COUNT(*) FROM checkin_events ce JOIN guests g2 ON g2.id = ce.guest_id
           WHERE g2.event_id = ?) AS checked
       FROM guests WHERE event_id = ?`,
    ).get(pass.attached_event_id, pass.attached_event_id),
  );
  const checkedIn = (counts?.checked ?? 0) > 0;
  const phase = pass.status === "consumed" || checkedIn
    ? "consumed"
    : event?.cancelled_at
      ? "cancelled"
      : "published";
  return {
    phase,
    confirmedGuests: counts?.confirmed ?? 0,
    checkedIn,
    invitationsOpened: (counts?.opened ?? 0) > 0,
  };
}

export interface RevokePassInput {
  operatorAccountId: string;
  passId: string;
  reason: string;
  mode: "revoke" | "refund";
}

/**
 * Revoke/refund one pass, executing slice 3's refundPolicy. The
 * operator IS the decision-maker for 'operator_decision' phases —
 * the typed reason is that decision, recorded with the policy's
 * guest-protection terms in the audit row. A spent (consumed)
 * night refuses: money for a night that happened is not clawed
 * back through this surface.
 */
export async function revokePass(
  input: RevokePassInput,
): Promise<OperatorResult<{ pass: OperatorPassView; policy: RefundPolicy }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  return withTransaction(async (db) => {
    if (!(await requireOperatorInTx(db, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const pass = await passById(db, input.passId);
    if (!pass) return { ok: false, code: "PASS_NOT_FOUND" } as const;
    if (pass.status === "refunded" || pass.status === "revoked" || pass.status === "expired") {
      return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    }
    const facts = await nightFacts(db, pass);
    const policy = refundPolicy(facts);
    if (policy.passOutcome === "spent") {
      return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
    }
    const before = { status: pass.status, attachedEventId: pass.attached_event_id };
    let after: Record<string, unknown>;
    if (policy.passOutcome === "return_available") {
      const claimed = await db.prepare(
        `UPDATE event_passes SET status = 'available', attached_event_id = NULL,
           activated_at = NULL WHERE id = ? AND status = ?`,
      ).run(pass.id, pass.status);
      if (claimed.changes !== 1) return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
      after = { status: "available", attachedEventId: null };
    } else {
      const status = input.mode === "refund" ? "refunded" : "revoked";
      const claimed = await db.prepare(`UPDATE event_passes SET status = ? WHERE id = ? AND status = ?`)
        .run(status, pass.id, pass.status);
      // Conditional update is the claim: no second ok/audit.
      if (claimed.changes !== 1) return { ok: false, code: "PASS_STATE_CONFLICT" } as const;
      after = { status, attachedEventId: pass.attached_event_id };
    }
    await audit(db, {
      actorAccountId: input.operatorAccountId,
      action: input.mode === "refund" ? "pass_refunded" : "pass_revoked",
      passId: pass.id, eventId: pass.attached_event_id,
      targetAccountId: pass.account_id, reason, before,
      after: {
        ...after, policyOutcome: policy.passOutcome,
        moneyOutcome: policy.moneyOutcome, creditMonths: policy.creditMonths,
        guestAccess: policy.guestAccess, hostEditing: policy.hostEditing,
      },
    });
    const updated = await passById(db, pass.id);
    return { ok: true, pass: toView(updated as PassRow), policy } as const;
  });
}

async function mutatePass(
  input: { operatorAccountId: string; passId: string; reason: string },
  action: string,
  apply: (db: DbAdapter, pass: PassRow) => Promise<
    | { ok: true; before: unknown; after: unknown; targetAccountId?: string | null }
    | { ok: false; code: OperatorErrorCode }
  >,
): Promise<OperatorResult<{ pass: OperatorPassView }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  return withTransaction(async (db) => {
    if (!(await requireOperatorInTx(db, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    const pass = await passById(db, input.passId);
    if (!pass) return { ok: false, code: "PASS_NOT_FOUND" } as const;
    const result = await apply(db, pass);
    if (!result.ok) return result;
    await audit(db, {
      actorAccountId: input.operatorAccountId, action, passId: pass.id,
      eventId: pass.attached_event_id,
      targetAccountId: result.targetAccountId ?? pass.account_id,
      reason, before: result.before, after: result.after,
    });
    const updated = await passById(db, pass.id);
    return { ok: true, pass: toView(updated as PassRow) } as const;
  });
}

/** Extend an unused pass's expiry (goodwill) — forward only. */
export async function extendPass(input: {
  operatorAccountId: string; passId: string; reason: string; expiresAt: string;
}): Promise<OperatorResult<{ pass: OperatorPassView }>> {
  const when = new Date(input.expiresAt).getTime();
  if (!Number.isFinite(when) || when <= Date.now()) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  return mutatePass(input, "pass_extended", async (db, pass) => {
    if (pass.status !== "available" && pass.status !== "active") {
      return { ok: false, code: "PASS_STATE_CONFLICT" };
    }
    if (pass.expires_at && when <= new Date(pass.expires_at).getTime()) {
      return { ok: false, code: "VALIDATION_FAILED" };
    }
    const claimed = await db.prepare(`UPDATE event_passes SET expires_at = ? WHERE id = ? AND status = ?`)
      .run(new Date(when).toISOString(), pass.id, pass.status);
    if (claimed.changes !== 1) return { ok: false, code: "PASS_STATE_CONFLICT" };
    return {
      ok: true,
      before: { expiresAt: pass.expires_at },
      after: { expiresAt: new Date(when).toISOString() },
    };
  });
}

/**
 * Change a pass's guest cap. Raising reconciles overflow debt
 * (slice 3 admit-and-reconcile: the audit row records the debt
 * before/after). Lowering below the live night's billable seats
 * refuses — a cap change never strands guests already invited.
 */
export async function setPassCap(input: {
  operatorAccountId: string; passId: string; reason: string; guestCap: number;
}): Promise<OperatorResult<{ pass: OperatorPassView }>> {
  if (!Number.isInteger(input.guestCap) || input.guestCap < 1 || input.guestCap > 100000) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  return mutatePass(input, "pass_cap_changed", async (db, pass) => {
    if (pass.status === "refunded" || pass.status === "revoked" || pass.status === "expired") {
      return { ok: false, code: "PASS_STATE_CONFLICT" };
    }
    const billable = pass.attached_event_id
      ? await countBillableGuests(db, pass.attached_event_id)
      : 0;
    if (input.guestCap < billable) return { ok: false, code: "PASS_STATE_CONFLICT" };
    const claimed = await db.prepare(`UPDATE event_passes SET guest_cap = ? WHERE id = ? AND status = ?`)
      .run(input.guestCap, pass.id, pass.status);
    if (claimed.changes !== 1) return { ok: false, code: "PASS_STATE_CONFLICT" };
    return {
      ok: true,
      before: { guestCap: pass.guest_cap, overflowSeatsBefore: Math.max(0, billable - pass.guest_cap) },
      after: { guestCap: input.guestCap, overflowSeatsAfter: Math.max(0, billable - input.guestCap) },
    };
  });
}

/** Move an AVAILABLE pass between accounts (assistant bought it,
 *  HR owns the event). Attached passes never move — attachment is
 *  immutable (slice 1). */
export async function movePass(input: {
  operatorAccountId: string; passId: string; reason: string; targetAccountId: string;
}): Promise<OperatorResult<{ pass: OperatorPassView }>> {
  return mutatePass(input, "pass_moved", async (db, pass) => {
    if (pass.status !== "available" || pass.attached_event_id) {
      return { ok: false, code: "PASS_STATE_CONFLICT" };
    }
    const target = row<{ id: string }>(
      await db.prepare(`SELECT id FROM host_accounts WHERE id = ?`).get(input.targetAccountId),
    );
    if (!target) return { ok: false, code: "ACCOUNT_NOT_FOUND" };
    const claimed = await db.prepare(`UPDATE event_passes SET account_id = ? WHERE id = ? AND status = 'available'`)
      .run(input.targetAccountId, pass.id);
    if (claimed.changes !== 1) return { ok: false, code: "PASS_STATE_CONFLICT" };
    return {
      ok: true, targetAccountId: input.targetAccountId,
      before: { accountId: pass.account_id },
      after: { accountId: input.targetAccountId },
    };
  });
}

export interface LedgerFilter {
  source?: string | null;
  status?: string | null;
  accountId?: string | null;
  limit?: number;
}

/** The who-paid ledger: passes with account email + event name.
 *  Counts/names of accounts and events only — never guest data. */
export async function listOperatorLedger(filter: LedgerFilter = {}): Promise<OperatorPassView[]> {
  const db = await getDb();
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.source) { where.push("p.source = ?"); args.push(filter.source); }
  if (filter.status) { where.push("p.status = ?"); args.push(filter.status); }
  if (filter.accountId) { where.push("p.account_id = ?"); args.push(filter.accountId); }
  const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500);
  const found = rows<PassRow>(
    await db.prepare(
      `${PASS_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY p.granted_at DESC LIMIT ?`,
    ).all(...args, limit),
  );
  return found.map(toView);
}

export interface AuditEntryView {
  id: string;
  actorKind: string;
  action: string;
  passId: string | null;
  eventId: string | null;
  targetAccountId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  createdAt: string;
}

function parseJson(value: string | null): unknown {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function toAuditView(r: Record<string, unknown>): AuditEntryView {
  return {
    id: r.id as string, actorKind: r.actor_kind as string,
    action: r.action as string, passId: (r.pass_id as string) ?? null,
    eventId: (r.event_id as string) ?? null,
    targetAccountId: (r.target_account_id as string) ?? null,
    before: parseJson(r.before_json as string | null),
    after: parseJson(r.after_json as string | null),
    reason: (r.reason as string) ?? null, createdAt: r.created_at as string,
  };
}

export async function listOperatorAudit(limit = 100): Promise<AuditEntryView[]> {
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT * FROM access_audit_log ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).all(Math.min(Math.max(limit, 1), 500)),
  );
  return found.map(toAuditView);
}

/** Record that the operator viewed account data (slice A §4:
 *  every operator page view of account data is audit-logged). */
export async function recordOperatorView(
  operatorAccountId: string, action: string, detail: Record<string, unknown>,
): Promise<void> {
  const db = await getDb();
  await db.prepare(
    `INSERT INTO access_audit_log
       (id, actor_account_id, actor_kind, action, after_json, created_at)
     VALUES (?, ?, 'operator', ?, ?, ?)`,
  ).run(randomUUID(), operatorAccountId, action, JSON.stringify(detail), nowIso());
}

export interface OperatorSearchResult {
  accounts: { id: string; email: string; createdAt: string; isOperator: boolean; passCount: number; eventCount: number }[];
  events: { id: string; name: string; date: string; publishedAt: string | null; ownerEmail: string | null }[];
}

/** Search accounts/events by email, name or id — counts only. */
export async function searchOperatorAccounts(query: string): Promise<OperatorSearchResult> {
  const db = await getDb();
  const q = query.trim().slice(0, 200);
  if (!q) return { accounts: [], events: [] };
  // LIKE parity (hardening slice C): SQLite LIKE folds ASCII case,
  // Postgres LIKE does not — the same search found "MixedCase@…"
  // locally and missed it in production. LOWER() on both sides is
  // the portable spelling. Backslash is stripped too: it is the
  // default LIKE escape on Postgres and a literal on SQLite.
  const like = `%${q.replace(/[%_\\]/g, "")}%`;
  const accounts = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT a.id, a.email, a.created_at, a.is_operator,
         (SELECT COUNT(*) FROM event_passes p WHERE p.account_id = a.id) AS pass_count,
         (SELECT COUNT(*) FROM events e WHERE e.owner_account_id = a.id) AS event_count
       FROM host_accounts a WHERE LOWER(a.email) LIKE LOWER(?) OR a.id = ?
       ORDER BY a.created_at DESC LIMIT 25`,
    ).all(like, q),
  );
  const events = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT e.id, e.name, e.date, e.published_at, a.email AS owner_email
       FROM events e LEFT JOIN host_accounts a ON a.id = e.owner_account_id
       WHERE LOWER(e.name) LIKE LOWER(?) OR e.id = ? ORDER BY e.created_at DESC LIMIT 25`,
    ).all(like, q),
  );
  return {
    accounts: accounts.map((a) => ({
      id: a.id as string, email: a.email as string,
      createdAt: a.created_at as string, isOperator: a.is_operator === 1,
      passCount: a.pass_count as number, eventCount: a.event_count as number,
    })),
    events: events.map((e) => ({
      id: e.id as string, name: e.name as string, date: e.date as string,
      publishedAt: (e.published_at as string) ?? null,
      ownerEmail: (e.owner_email as string) ?? null,
    })),
  };
}

export interface HostPassHistory {
  passes: OperatorPassView[];
  entries: { action: string; passId: string | null; createdAt: string }[];
}

/** A host's OWN pass history (slice A §5.4): their passes and the
 *  actions on them — action + date only, never the operator's
 *  identity or internal reason. */
export async function listHostPassHistory(accountId: string): Promise<HostPassHistory> {
  const db = await getDb();
  const passes = rows<PassRow>(
    await db.prepare(`${PASS_SELECT} WHERE p.account_id = ? ORDER BY p.granted_at DESC`)
      .all(accountId),
  );
  const entries = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT action, pass_id, created_at FROM access_audit_log
       WHERE target_account_id = ? AND action LIKE 'pass_%'
       ORDER BY created_at DESC LIMIT 100`,
    ).all(accountId),
  );
  return {
    passes: passes.map((p) => ({ ...toView(p), accountEmail: null })),
    entries: entries.map((e) => ({
      action: e.action as string, passId: (e.pass_id as string) ?? null,
      createdAt: e.created_at as string,
    })),
  };
}
