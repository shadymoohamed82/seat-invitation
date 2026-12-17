/**
 * Account-data feature — erasure EXECUTION operator queue
 * (market-gaps2 slice B; docs/account-data-erasure.md).
 *
 * The owner-facing path (erasure.ts) records a request and deletes
 * nothing. This module is the operator-only second half:
 *
 *   request (owner) -> review (operator, reason) -> execute
 *   (operator, fresh step-up at the route, typed reason + ERASE
 *   confirm) -> executed (counts stored, idempotent replay).
 *
 * Safety shape, deliberate:
 * - Operator flag re-checked INSIDE every transaction (a route
 *   bug cannot erase); routes add session + CSRF + step-up.
 * - Approval is refused while blockers live (upcoming event,
 *   active pass, workspace with other members, operator account)
 *   and execution re-checks them — a night that appeared after
 *   approval stops execution, guests are never stranded.
 * - Scope is the requesting account's OWNED data only. The demo
 *   (never owned, plus an explicit guard), foreign accounts'
 *   events and unowned legacy events are untouched by
 *   construction — every DELETE is owner-scoped.
 * - One transaction, explicit cascade order (below). The account
 *   row becomes an anonymised tombstone so retained accounting
 *   (event_passes, access_audit_log) keeps a valid, PII-free FK
 *   target; audit rows survive with account link + detail scrubbed
 *   for the erased events.
 * - Nothing is sent automatically, ever. The operator tells the
 *   requester by hand.
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { recordAudit } from "@/lib/audit";
import { erasurePreview, type ErasurePreview } from "./erasure";
import {
  cleanupErasedPhotoObjects, collectErasurePhotoObjectRefs,
  type ErasurePhotoCleanup,
} from "@/lib/photo-object-lifecycle";

export type ErasureExecutionErrorCode =
  | "OPERATOR_REQUIRED" | "REASON_REQUIRED" | "ERASURE_REQUEST_NOT_FOUND"
  | "ERASURE_BLOCKED" | "ERASURE_NOT_REVIEWED" | "ERASURE_CONFIRM_REQUIRED";

export interface OperatorErasureQueueItem {
  id: string;
  accountId: string;
  accountEmail: string;
  status: string;
  requestedAt: string;
  preview: ErasurePreview;
}

export interface ErasureExecutionCounts {
  events: number; guests: number; halls: number; templates: number;
  sessions: number; workspaceMemberships: number;
  /** Maturity slice C (additive; absent in pre-C stored counts):
   *  object photos deleted / left pending after erasure. Pending
   *  keys are in the result's photoObjectCleanup, and the orphan
   *  sweep is the backstop — never silently assumed deleted. */
  photoObjectsDeleted?: number;
  photoObjectsPending?: number;
}

type Result<T> = ({ ok: true } & T) | { ok: false; code: ErasureExecutionErrorCode };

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
  targetAccountId: string, reason: string, after: unknown,
): Promise<void> {
  await db.prepare(
    `INSERT INTO access_audit_log
       (id, actor_account_id, actor_kind, action, pass_id, event_id,
        target_account_id, before_json, after_json, reason, created_at)
     VALUES (?, ?, 'operator', ?, NULL, NULL, ?, NULL, ?, ?, ?)`,
  ).run(randomUUID(), operatorId, action, targetAccountId,
    JSON.stringify(after), reason, nowIso());
}

/** Queue for the operator page/API: pending + approved, oldest
 *  first, each with a FRESH dry-run preview (counts + blockers).
 *  The requester's email is shown — the queue's whole purpose is
 *  identifying whose request this is; no guest is ever named. */
export async function listOperatorErasureQueue(): Promise<OperatorErasureQueueItem[]> {
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db.prepare(
      `SELECT r.id, r.account_id, r.status, r.requested_at, a.email
         FROM erasure_requests r JOIN host_accounts a ON a.id = r.account_id
        WHERE r.status IN ('pending', 'approved')
        ORDER BY r.requested_at`,
    ).all(),
  );
  const queue: OperatorErasureQueueItem[] = [];
  for (const r of found) {
    queue.push({
      id: r.id as string,
      accountId: r.account_id as string,
      accountEmail: r.email as string,
      status: r.status as string,
      requestedAt: r.requested_at as string,
      preview: await erasurePreview(r.account_id as string),
    });
  }
  return queue;
}

export async function reviewErasureRequest(input: {
  operatorAccountId: string; requestId: string;
  decision: "approve" | "reject"; reason: string;
}): Promise<Result<{ status: string }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  // Blockers are read before the claim; approval re-checks inside
  // the transaction via the same preview the queue showed.
  const db = await getDb();
  const req = row<{ account_id: string; status: string }>(
    await db.prepare(`SELECT account_id, status FROM erasure_requests WHERE id = ?`)
      .get(input.requestId),
  );
  if (!req) return { ok: false, code: "ERASURE_REQUEST_NOT_FOUND" };
  if (input.decision === "approve" && req.status === "pending") {
    const preview = await erasurePreview(req.account_id);
    if (preview.blockers.length > 0) return { ok: false, code: "ERASURE_BLOCKED" };
  }
  const next = input.decision === "approve" ? "approved" : "rejected";
  return withTransaction(async (tx) => {
    if (!(await isOperator(tx, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    // CAS claim: only a still-pending request can be reviewed;
    // a concurrent reviewer/cancel makes this rows=0.
    const claimed = await tx.prepare(
      `UPDATE erasure_requests
          SET status = ?, reviewed_at = ?, reviewed_by_account_id = ?,
              review_reason = ?, resolved_at = ?
        WHERE id = ? AND status = 'pending'`,
    ).run(next, nowIso(), input.operatorAccountId, reason,
      input.decision === "reject" ? nowIso() : null, input.requestId);
    if (claimed.changes !== 1) {
      return { ok: false, code: "ERASURE_NOT_REVIEWED" } as const;
    }
    await operatorAudit(tx, input.operatorAccountId,
      input.decision === "approve" ? "erasure_approved" : "erasure_rejected",
      req.account_id, reason, { requestId: input.requestId });
    await recordAudit(null,
      input.decision === "approve" ? "account_erasure_approved" : "account_erasure_rejected",
      "system", undefined, req.account_id);
    return { ok: true, status: next } as const;
  });
}

/** Explicit cascade, one transaction. Order matters (FKs):
 *  event children without cascade first, seats released before
 *  guests (011 composite FKs), guests, then the event row
 *  (tables/seats/rules cascade); halls after events (pins);
 *  identity/session rows; account tombstone LAST. */
async function eraseOwnedEvents(
  tx: DbAdapter, accountId: string, counts: ErasureExecutionCounts,
): Promise<Set<string>> {
  const eventRows = rows<{ id: string; venue_id: string | null }>(
    await tx.prepare(
      `SELECT id, venue_id FROM events WHERE owner_account_id = ?`).all(accountId),
  );
  counts.events = eventRows.length;
  const venueIds = new Set<string>();
  for (const ev of eventRows) {
    if (ev.venue_id) venueIds.add(ev.venue_id);
    counts.guests += Number(row<{ n: number }>(await tx.prepare(
      `SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(ev.id))?.n ?? 0);
    // Anonymised tombstone: old links answer "deleted", the name
    // (often the couple's) does not survive erasure. Invite-token
    // tombstones are dropped — tokens are credentials, not history.
    await tx.prepare(
      `INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
       VALUES (?, '', ?)`,
    ).run(ev.id, nowIso());
    await tx.prepare(
      `UPDATE deleted_events SET event_name = '' WHERE event_id = ?`).run(ev.id);
    await tx.prepare(
      `DELETE FROM deleted_event_invites WHERE event_id = ?`).run(ev.id);
    await tx.prepare(
      `DELETE FROM checkin_events WHERE guest_id IN
         (SELECT id FROM guests WHERE event_id = ?)`).run(ev.id);
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL,
              hold_expires_at = NULL, booked_by_guest_id = NULL
        WHERE event_id = ?`).run(ev.id);
    await tx.prepare(`DELETE FROM guests WHERE event_id = ?`).run(ev.id);
    for (const table of [
      "event_identity_overrides", "event_client_labels",
      "event_wedding_film", "event_catering_freeze", "event_print_runs",
      "activation_codes", "activation_requests",
    ]) {
      await tx.prepare(`DELETE FROM ${table} WHERE event_id = ?`).run(ev.id);
    }
    await tx.prepare(`DELETE FROM ai_requests WHERE event_id = ?`).run(ev.id);
    // Retained pass: unlink from the dying event, keep the money row.
    await tx.prepare(
      `UPDATE event_passes SET attached_event_id = NULL
        WHERE attached_event_id = ?`).run(ev.id);
    // Audit trail survives; detail (may name guests) is scrubbed.
    await tx.prepare(
      `UPDATE audit_log SET detail = NULL WHERE event_id = ?`).run(ev.id);
    await tx.prepare(`DELETE FROM events WHERE id = ?`).run(ev.id);
  }
  return venueIds;
}

async function eraseAccountData(
  tx: DbAdapter, accountId: string,
): Promise<ErasureExecutionCounts> {
  const counts: ErasureExecutionCounts = {
    events: 0, guests: 0, halls: 0, templates: 0,
    sessions: 0, workspaceMemberships: 0,
  };
  const venueIds = await eraseOwnedEvents(tx, accountId, counts);
  // Custom venues nobody else references (shared catalogue stays).
  for (const venueId of venueIds) {
    await tx.prepare(
      `DELETE FROM venues WHERE id = ? AND is_custom = 1
         AND NOT EXISTS (SELECT 1 FROM events WHERE venue_id = ?)`,
    ).run(venueId, venueId);
  }
  await tx.prepare(
    `DELETE FROM hall_setup_versions WHERE setup_id IN
       (SELECT s.id FROM hall_setups s JOIN halls h ON h.id = s.hall_id
         WHERE h.owner_account_id = ?)`).run(accountId);
  await tx.prepare(
    `DELETE FROM hall_setups WHERE hall_id IN
       (SELECT id FROM halls WHERE owner_account_id = ?)`).run(accountId);
  const photoHashes = rows<{ photo_hash: string | null }>(
    await tx.prepare(
      `SELECT photo_hash FROM halls WHERE owner_account_id = ?`).all(accountId),
  );
  counts.halls = (await tx.prepare(
    `DELETE FROM halls WHERE owner_account_id = ?`).run(accountId)).changes;
  for (const p of photoHashes) {
    if (p.photo_hash) {
      await tx.prepare(
        `DELETE FROM hall_photos WHERE hash = ?
           AND NOT EXISTS (SELECT 1 FROM halls WHERE photo_hash = ?)`,
      ).run(p.photo_hash, p.photo_hash);
    }
  }
  await tx.prepare(
    `DELETE FROM hall_event_keys WHERE owner_account_id = ?`).run(accountId);
  counts.templates = (await tx.prepare(
    `DELETE FROM event_templates WHERE owner_account_id = ?`).run(accountId)).changes;
  await tx.prepare(
    `DELETE FROM organizer_profiles WHERE account_id = ?`).run(accountId);
  await tx.prepare(
    `DELETE FROM event_client_labels WHERE owner_account_id = ?`).run(accountId);
  // Workspaces: blocker already proved no other member depends on
  // an owned workspace; memberless owned workspaces go with it.
  await tx.prepare(
    `DELETE FROM workspace_invites
      WHERE invited_by_account_id = ? OR accepted_by_account_id = ?`,
  ).run(accountId, accountId);
  counts.workspaceMemberships = (await tx.prepare(
    `DELETE FROM workspace_members WHERE account_id = ?`).run(accountId)).changes;
  await tx.prepare(
    `DELETE FROM workspace_audit_log WHERE workspace_id IN
       (SELECT id FROM workspaces WHERE created_by_account_id = ?)`,
  ).run(accountId);
  await tx.prepare(
    `DELETE FROM workspaces WHERE created_by_account_id = ?`).run(accountId);
  await tx.prepare(`DELETE FROM ai_create_keys WHERE account_id = ?`).run(accountId);
  // Identity + sessions: sign-in becomes impossible.
  counts.sessions = (await tx.prepare(
    `DELETE FROM host_sessions WHERE account_id = ?`).run(accountId)).changes;
  for (const table of ["auth_sessions", "account_identities", "auth_passkeys"]) {
    await tx.prepare(`DELETE FROM ${table} WHERE account_id = ?`).run(accountId);
  }
  const email = row<{ email: string }>(
    await tx.prepare(`SELECT email FROM host_accounts WHERE id = ?`).get(accountId),
  )?.email;
  if (email) {
    await tx.prepare(
      `DELETE FROM auth_verifications WHERE identifier = ?`).run(email);
  }
  // Account-level audit rows: keep the trail, drop the link.
  await tx.prepare(
    `UPDATE audit_log SET account_id = NULL, detail = NULL
      WHERE account_id = ?`).run(accountId);
  // Tombstone LAST: no personal data, retained FKs stay valid.
  await tx.prepare(
    `UPDATE host_accounts
        SET email = ?, password_hash = 'erased', reset_code_hash = NULL,
            display_name = NULL, image_url = NULL, email_verified = FALSE,
            email_verified_at = NULL, email_verified_via = NULL,
            is_operator = 0, erased_at = ?
      WHERE id = ?`,
  ).run(`erased-${accountId}@erased.invalid`, nowIso(), accountId);
  return counts;
}

export async function executeErasureRequest(input: {
  operatorAccountId: string; requestId: string;
  reason: string; confirm: string;
  /** Test/operator injection for the object store; production
   *  callers omit it (env config, flag OFF = pending, reported). */
  photoObjectDeps?: { env?: Record<string, string | undefined>; fetchFn?: typeof fetch };
}): Promise<Result<{
  status: string; alreadyExecuted: boolean; counts: ErasureExecutionCounts;
  photoObjectCleanup?: ErasurePhotoCleanup;
}>> {
  const reason = cleanReason(input.reason);
  if (!reason) return { ok: false, code: "REASON_REQUIRED" };
  if (input.confirm !== "ERASE") {
    return { ok: false, code: "ERASURE_CONFIRM_REQUIRED" };
  }
  const db = await getDb();
  const req = row<{ account_id: string; status: string; execution_json: string | null }>(
    await db.prepare(
      `SELECT account_id, status, execution_json FROM erasure_requests WHERE id = ?`,
    ).get(input.requestId),
  );
  if (!req) return { ok: false, code: "ERASURE_REQUEST_NOT_FOUND" };
  if (req.status === "executed") {
    // Idempotent replay: stored counts, nothing deleted again.
    return {
      ok: true, status: "executed", alreadyExecuted: true,
      counts: JSON.parse(req.execution_json ?? "{}") as ErasureExecutionCounts,
    };
  }
  if (req.status !== "approved") {
    return { ok: false, code: "ERASURE_NOT_REVIEWED" };
  }
  const preview = await erasurePreview(req.account_id);
  if (preview.blockers.length > 0) return { ok: false, code: "ERASURE_BLOCKED" };
  const demoOwned = row(await db.prepare(
    `SELECT id FROM events WHERE id = ? AND owner_account_id = ?`,
  ).get(DEMO_EVENT_ID, req.account_id));
  if (demoOwned) return { ok: false, code: "ERASURE_BLOCKED" };

  // Object-photo candidates BEFORE the transaction deletes the
  // events/venues that reference them (maturity slice C). The
  // objects themselves are deleted only after commit, and only
  // if no surviving venue still references the key.
  const photoCandidates = await collectErasurePhotoObjectRefs(req.account_id);
  const executed = await withTransaction(async (tx) => {
    if (!(await isOperator(tx, input.operatorAccountId))) {
      return { ok: false, code: "OPERATOR_REQUIRED" } as const;
    }
    // CAS claim inside the erasure transaction: exactly one
    // executor wins; the loser sees rows=0 and deletes nothing.
    const claimed = await tx.prepare(
      `UPDATE erasure_requests SET status = 'executed', executed_at = ?,
              executed_by_account_id = ?, resolved_at = ?
        WHERE id = ? AND status = 'approved'`,
    ).run(nowIso(), input.operatorAccountId, nowIso(), input.requestId);
    if (claimed.changes !== 1) {
      return { ok: false, code: "ERASURE_NOT_REVIEWED" } as const;
    }
    const counts = await eraseAccountData(tx, req.account_id);
    await tx.prepare(
      `UPDATE erasure_requests SET execution_json = ? WHERE id = ?`,
    ).run(JSON.stringify(counts), input.requestId);
    await operatorAudit(tx, input.operatorAccountId, "erasure_executed",
      req.account_id, reason, { requestId: input.requestId, counts });
    await recordAudit(null, "account_erasure_executed", "system",
      `events=${counts.events} guests=${counts.guests}`);
    return {
      ok: true, status: "executed", alreadyExecuted: false, counts,
    } as const;
  });
  if (!executed.ok) return executed;
  const photoObjectCleanup = await cleanupErasedPhotoObjects(
    photoCandidates, input.photoObjectDeps,
  );
  const counts: ErasureExecutionCounts = {
    ...executed.counts,
    photoObjectsDeleted: photoObjectCleanup.deleted.length,
    photoObjectsPending: photoObjectCleanup.pending.length,
  };
  // Second write merges cleanup counts into the stored record.
  // A crash between commit and here loses only these two numbers:
  // the objects stay unreferenced and the orphan sweep reclaims
  // them; erasure itself is already durable and idempotent.
  await db.prepare(
    `UPDATE erasure_requests SET execution_json = ? WHERE id = ?`,
  ).run(JSON.stringify(counts), input.requestId);
  return { ...executed, counts, photoObjectCleanup };
}
