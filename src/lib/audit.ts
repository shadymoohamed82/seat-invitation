/**
 * Audit trail (v2.7, architecture round).
 *
 * Sensitive operations write one row here — who (host / deputy /
 * system), what, on which event, when. The host can read their own
 * event's history at GET /api/events/[id]/audit. Rows are never
 * deleted by the app: the trail is the record.
 *
 * What is audited: host-secret regeneration, recovery use, deputy
 * create/revoke, event delete, settings changes, numbers-deadline
 * moves, door-PIN changes, demo reset, organizer-profile changes,
 * guest-link revocation (ATLAS W2-11; detail names the guest,
 * never the old or new token/entry code).
 * What is NOT audited: guest reads, seat holds/confirms, check-in
 * scans (those are operational volume, not sensitive ops — the
 * check-in history already exists as checkin_events).
 *
 * ACCOUNT-LEVEL actions (organizer_profile_changed) carry
 * event_id NULL: the table is event-scoped and an account has no
 * event. They do not appear in any event's audit view (listAudit is
 * event-scoped); they exist in the table for a future
 * account-level audit view. Their detail carries no values.
 *
 * Privacy: the actor is recorded as a role ("host" / "deputy" /
 * "system"), never a raw secret, token, PIN or recovery code.
 * Detail is scrubbed at this funnel (redactSecrets) and producers
 * store ids/counts, not copies of guest names — the host-visible
 * record joins current guest data at read time, so a removed or
 * erased guest's name does not live on in the trail.
 */
import { getDb, row, rows, nowIso } from "./db";
import { getTableColumns } from "./migrations";
import { newId } from "./tokens";
import { redactSecrets } from "./logger";

export type AuditAction =
  | "host_secret_regenerated"
  | "host_recovered"
  // Design2 security: operator break-glass recovery of a legacy
  // no-proof event (detail is generic; the reason lives only in
  // the operator trail, secrets/hashes in neither).
  | "host_secret_operator_recovered"
  | "deputy_created"
  | "deputy_revoked"
  | "event_deleted"
  | "settings_changed"
  | "numbers_deadline_changed"
  | "door_pin_changed"
  | "door_credential_rotated"
  | "door_credential_revoked"
  | "door_mode_changed"
  | "demo_reset"
  | "event_claimed"
  // Slice 6: legacy secret/recovery/deputy retired at claim under
  // account-authority mode. Detail carries no secret values.
  | "host_secret_retired"
  | "organizer_profile_changed"
  // O5: per-event identity overrides (created / updated / cleared)
  // — event-scoped, unlike the account-level profile change.
  | "event_identity_overrides_changed"
  // Direction 3, stage 1: an approved AI draft ("Use this text").
  // Detail carries the prompt version only ("write-v1") — never
  // draft text, never the prompt, never guest/host data.
  | "ai_draft_created"
  // Direction 3, event creation: the assistant's confirm tap
  // created an event (POST /api/ai/create). Detail carries the
  // prompt version only ("create-v1") — never the proposal.
  | "ai_event_created"
  // ATLAS W2-06: a bulk guest edit (group/meal/remove) and its undo.
  // Detail is JSON: action, value, count, and per-guest id +
  // previous group+meal (NO names — privacy slice A; history joins
  // names from current guest rows at read time) — the host-visible
  // record AND the server-side undo source. Never names, phones,
  // tokens, or entry codes.
  | "guests_bulk_updated"
  | "guests_bulk_undone"
  // ATLAS W2-11: the host/deputy revoked a guest's forwarded link
  // from the Guests row (token + entry code rotated together).
  | "guest_link_revoked"
  // Name-system: organizer corrected a guest's spelling. Detail
  // carries the guest id only — never either spelling, so an
  // erased guest's name does not live on in the trail.
  | "guest_renamed"
  // Wave 4 Slice 4: host walk-in decisions from the exception inbox.
  | "walkin_admitted"
  | "walkin_declined"
  // Market2 slice A: link-lifetime enforcement refused a guest
  // view/reply or door attempt past its close. Detail is the
  // action only; deduped to once per event+action per day so a
  // stale link cannot flood the trail. Never tokens/codes.
  | "link_lifetime_blocked"
  // Market gaps 9.10: account-level data rights. Rows carry
  // account_id (migration 038), event_id NULL, detail = counts
  // only — never the email, never exported content.
  | "account_data_exported"
  | "account_erasure_requested"
  | "account_erasure_cancelled"
  // Market-gaps2 slice B: operator review/execution of an erasure
  // request (counts only) + support break-glass D8 (host-visible
  // generic detail; the reason lives only in the operator trail).
  | "account_erasure_approved"
  | "account_erasure_rejected"
  | "account_erasure_executed"
  | "support_access_granted"
  | "support_access_used"
  | "support_access_revoked"
  // S3 InvitationDesign persistence: a design revision was
  // appended. Detail is designAuditEvent JSON — revision, hashes,
  // source, actor account id only; never names, text or photos.
  | "invitation_design_revision";

export interface AuditEntry {
  id: string;
  eventId: string | null;
  /** Account the action belongs to (account-level rows, 038). */
  accountId: string | null;
  action: AuditAction;
  actor: "host" | "deputy" | "system" | "team";
  detail: string | null;
  createdAt: string;
}

export async function recordAudit(
  eventId: string | null,
  action: AuditAction,
  actor: AuditEntry["actor"],
  detail?: string,
  accountId?: string | null,
): Promise<AuditEntry> {
  const entry: AuditEntry = {
    id: newId(),
    eventId,
    accountId: accountId ?? null,
    action,
    actor,
    // Minimisation funnel (privacy slice A): credential/personal
    // shapes (token, entry code, phone, email, sensitive params)
    // never persist in audit detail, whatever a call site built.
    // guests_bulk_* is exempt: its detail is the undo payload
    // (guest ids + previous group/meal labels only — no names,
    // phones or codes by construction in features/guests/bulk.ts),
    // and scrubbing a host-typed group/meal label would break undo.
    detail:
      detail == null ||
      action === "guests_bulk_updated" ||
      action === "guests_bulk_undone"
        ? (detail ?? null)
        : redactSecrets(detail),
    createdAt: nowIso(),
  };
  const db = await getDb();
  // Pre-038 databases have no account_id column yet (partial-migration
  // states, live before db:migrate): audit must never break the
  // operation it records, so write the legacy column set there.
  const hasAccountId = (await getTableColumns(db, "audit_log")).includes("account_id");
  if (hasAccountId) {
    await db.prepare(
        `INSERT INTO audit_log (id, event_id, account_id, action, actor, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(entry.id, entry.eventId, entry.accountId, entry.action, entry.actor, entry.detail, entry.createdAt);
  } else {
    await db.prepare(
        `INSERT INTO audit_log (id, event_id, action, actor, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(entry.id, entry.eventId, entry.action, entry.actor, entry.detail, entry.createdAt);
  }
  return entry;
}

/** Newest first, capped — the dashboard shows history, not a dump. */
export async function listAudit(eventId: string, limit = 100): Promise<AuditEntry[]> {
  // Clamp caller-supplied limits (SaaS-eng): NaN/negative/huge must
  // never become an unbounded dump. Same shape as operator audit.
  limit = Math.min(Math.max(Math.floor(limit) || 100, 1), 500);
  const found = rows<Record<string, unknown>>(
    await (await getDb()).prepare(
        `SELECT * FROM audit_log WHERE event_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(eventId, limit),
  );
  return found.map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string | null,
    accountId: (r.account_id as string | null) ?? null,
    action: r.action as AuditAction,
    actor: r.actor as AuditEntry["actor"],
    detail: (r.detail as string | null) ?? null,
    createdAt: r.created_at as string,
  }));
}

/** For tests: how many audit rows exist for an event. */
export async function auditCount(eventId: string): Promise<number> {
  const found = row<{ n: number }>(
    await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE event_id = ?`)
      .get(eventId),
  );
  return found?.n ?? 0;
}
