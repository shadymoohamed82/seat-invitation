/**
 * Delete + tombstones (feature boundaries row 5, slice 5E; plan
 * E9, Group J) — extracted from the events hub (events.ts) inside
 * the feature, behind the public index. The tombstone write splits
 * into writeDeleteTombstones(tx, id); the delete order is
 * documented once there and the statement order is unchanged
 * (R-9 FK lessons; the withTransaction callback stays whole).
 *
 * Server-only: imports the database — client components must
 * never import the feature index that re-exports this (1d lesson).
 */
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasCredentialColumns, tokenLookupHash } from "@/lib/guest-credentials";

/**
 * Write the delete tombstones (v2.4, item 5) inside the caller's
 * delete transaction: the event's name and every guest's invitation
 * token, so every surface that knew the event can answer 410
 * "deleted by the host" instead of a generic 404.
 *
 * THE DELETE ORDER (documented once, here — plan E9; statement
 * order in deleteEvent below is unchanged, R-9): tombstones FIRST,
 * then check-in events (they reference guests WITHOUT a cascade),
 * then RELEASE the seats (S-10 composite FKs to guests), then the
 * guests (bookings cascade off guests while bookings.seat_id has
 * NO cascade — deleting the event row first would cascade to the
 * seats while a booking still referenced one and Postgres refuses
 * with a foreign-key violation, the v2.2 live bug; SQLite never
 * enforces FKs, so the SQLite suite passed while live Neon
 * failed), then the event row (tables, seats and keep-apart rules
 * die with it, ON DELETE CASCADE). All in ONE transaction: a
 * half-deleted event is impossible.
 */
async function writeDeleteTombstones(tx: DbAdapter, id: string): Promise<void> {
  // Tombstones FIRST (v2.4, item 5): the event's name and every
  // guest's invitation token, written in the SAME transaction as the
  // delete — a half-deleted event can never leave a link pointing
  // at nothing. The rows let every surface that knew the event
  // answer 410 "deleted by the host" instead of a generic 404.
  const eventRow = row<{ name: string }>(
    await tx.prepare(`SELECT name FROM events WHERE id = ?`).get(id),
  );
  if (eventRow) {
    const deletedAt = nowIso();
    await tx.prepare(
      `INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at) VALUES (?, ?, ?)`,
    ).run(id, eventRow.name, deletedAt);
    // Tombstone keys are token LOOKUP HASHES (052) — a deleted
    // event must not leave usable invitation tokens at rest. The
    // column keeps its historical name until phase-2 contract.
    const derived = await hasCredentialColumns(tx);
    const tokens = rows<{ token: string | null; token_hash: string | null }>(
      await tx
        .prepare(
          derived
            ? `SELECT token, token_hash FROM guests WHERE event_id = ?
               AND (token IS NOT NULL OR token_hash IS NOT NULL)`
            : `SELECT token, NULL AS token_hash FROM guests WHERE event_id = ?
               AND token IS NOT NULL`,
        )
        .all(id),
    );
    const insertInvite = tx.prepare(
      `INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at) VALUES (?, ?, ?, ?)`,
    );
    for (const t of tokens) {
      const key = t.token_hash ?? (t.token ? tokenLookupHash(t.token) : null);
      if (key) await insertInvite.run(key, id, eventRow.name, deletedAt);
    }
  }
}

/**
 * Event children the events-row delete does NOT cascade to
 * (SEC2/SEC7 audit): FK children added after v2.2 without
 * ON DELETE CASCADE (client label, wedding film, catering
 * freeze, print runs, activation codes/requests — deleting a
 * labelled/published event threw an FK violation), plus the
 * no-FK rows that quote guest data (removed-guest tombstone
 * snapshot, agent task input/result, automation/webhook
 * payloads, ai_requests). The account-erasure path
 * (erasure-execution.ts) already cleans exactly this set per
 * event; a host deleting their own event must leave no more
 * guest data behind than erasure does — restore is impossible
 * once the event is gone, so a surviving snapshot is pure
 * retained PII. Money/audit trails survive scrubbed/unlinked,
 * same as erasure; the deliberate 410 tombstones stay.
 */
async function deleteEventChildren(tx: DbAdapter, id: string): Promise<void> {
  await tx.prepare(`DELETE FROM deleted_guests WHERE event_id = ?`).run(id);
  await tx.prepare(
    `DELETE FROM agent_approvals WHERE task_id IN
       (SELECT id FROM agent_tasks WHERE event_id = ?)`,
  ).run(id);
  await tx.prepare(`DELETE FROM agent_tasks WHERE event_id = ?`).run(id);
  for (const table of [
    "automation_outbox", "automation_runs",
    "automation_inbox", "webhook_deliveries",
  ]) {
    await tx.prepare(`DELETE FROM ${table} WHERE occasion_id = ?`).run(id);
  }
  await tx.prepare(
    `UPDATE support_access_grants
        SET reason = '[erased]', revoke_reason = NULL,
            revoked_at = COALESCE(revoked_at, ?)
      WHERE event_id = ?`,
  ).run(nowIso(), id);
  await tx.prepare(
    `UPDATE access_audit_log
        SET before_json = NULL, after_json = NULL, reason = NULL
      WHERE event_id = ?`,
  ).run(id);
  for (const table of [
    "event_identity_overrides", "event_client_labels",
    "event_wedding_film", "event_design_revisions",
    "event_catering_freeze", "event_print_runs",
    "activation_codes", "activation_requests",
  ]) {
    await tx.prepare(`DELETE FROM ${table} WHERE event_id = ?`).run(id);
  }
  await tx.prepare(`DELETE FROM ai_requests WHERE event_id = ?`).run(id);
  // Retained pass: unlink from the dying event, keep the money row.
  await tx.prepare(
    `UPDATE event_passes SET attached_event_id = NULL
      WHERE attached_event_id = ?`,
  ).run(id);
  // Audit trail survives; detail (may name guests) is scrubbed.
  await tx.prepare(
    `UPDATE audit_log SET detail = NULL WHERE event_id = ?`,
  ).run(id);
}

/**
 * Delete an event and everything in it (v2.2). Returns false when
 * the event does not exist. One transaction, in the order
 * writeDeleteTombstones documents above. The caller (the DELETE
 * route) is host-gated.
 */
export async function deleteEvent(id: string): Promise<boolean> {
  let deleted = false;
  await withTransaction(async (tx) => {
    await writeDeleteTombstones(tx, id);
    await deleteEventChildren(tx, id);
    await tx.prepare(
      `DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(id);
    // S-10 (migration 011): seats.booked_by / held_by now carry
    // composite FKs to guests, so the seats must be RELEASED before
    // the guests are deleted — deleting the guests first would hit
    // the FK while seats still reference them. The release is
    // idempotent (already-free seats match nothing) and the event
    // delete below still cascades the seats/tables away.
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL WHERE event_id = ?`,
    ).run(id);
    await tx.prepare(`DELETE FROM guests WHERE event_id = ?`).run(id);
    deleted =
      (await tx.prepare(`DELETE FROM events WHERE id = ?`).run(id)).changes > 0;
  });
  if (deleted) await recordAudit(id, "event_deleted", "host");
  return deleted;
}

export interface DeletedEvent {
  eventId: string;
  eventName: string;
  deletedAt: string;
}

/** The tombstone for a deleted event id (general link, dashboard). */
export async function getDeletedEvent(eventId: string): Promise<DeletedEvent | undefined> {
  const r = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM deleted_events WHERE event_id = ?`)
      .get(eventId),
  );
  if (!r) return undefined;
  return {
    eventId: r.event_id as string,
    eventName: r.event_name as string,
    deletedAt: r.deleted_at as string,
  };
}

/** The tombstone for a deleted guest's invitation token. */
export async function getDeletedEventByToken(token: string): Promise<DeletedEvent | undefined> {
  const r = row<Record<string, unknown>>(
    await (await getDb()).prepare(
      `SELECT * FROM deleted_event_invites WHERE token = ? OR token = ?`,
    ).get(tokenLookupHash(token), token),
  );
  if (!r) return undefined;
  return {
    eventId: r.event_id as string,
    eventName: r.event_name as string,
    deletedAt: r.deleted_at as string,
  };
}
