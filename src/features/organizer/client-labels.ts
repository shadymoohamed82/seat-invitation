/**
 * Client labels (Wave 3 Slice 4 — organizer portfolio, atlas
 * W3-06): a private per-event tag ("Meridian HR") so a
 * professional organizer can tell clients apart at a glance and
 * filter to one client before screen-sharing — separation you
 * can see, without building a company entity.
 *
 * Privacy by shape (migration 029): labels live in their own
 * table, never on the events row, so they cannot ride in
 * publicEvent, listVisibleEvents, guest or door payloads. Every
 * query is owner-scoped: the account id comes from the session,
 * never from a request body, and a label grants no access.
 * The demo never carries a label.
 *
 * Seam for Slice 3: the my-halls one-tap route can call
 * setClientLabel with the client name typed there — one line,
 * no schema change.
 *
 * Server-only: imports the database.
 */
import { getDb, row, rows } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { normalizeClientLabel } from "@/lib/shared/persona-front-door";

export type SetClientLabelResult =
  | { ok: true; label: string | null }
  | { ok: false; reason: "not-owner" | "demo" | "too-long" };

/**
 * Set or clear (empty/null) one event's client label. Only the
 * account that owns the event may write it; anyone else — and
 * the demo — is refused without revealing whether a label exists.
 */
export async function setClientLabel(
  accountId: string,
  eventId: string,
  rawLabel: string | null,
): Promise<SetClientLabelResult> {
  if (eventId === DEMO_EVENT_ID) return { ok: false, reason: "demo" };
  if (typeof rawLabel === "string" && rawLabel.trim().length > 60) {
    return { ok: false, reason: "too-long" };
  }
  const db = await getDb();
  const event = row<{ owner_account_id: string | null }>(
    await db
      .prepare("SELECT owner_account_id FROM events WHERE id = ?")
      .get(eventId),
  );
  if (!event || event.owner_account_id !== accountId) {
    return { ok: false, reason: "not-owner" };
  }
  const label = normalizeClientLabel(rawLabel);
  if (label === null) {
    await db
      .prepare(
        "DELETE FROM event_client_labels WHERE event_id = ? AND owner_account_id = ?",
      )
      .run(eventId, accountId);
    return { ok: true, label: null };
  }
  await db
    .prepare(
      `INSERT INTO event_client_labels (event_id, owner_account_id, label, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(event_id) DO UPDATE SET label = excluded.label, updated_at = excluded.updated_at`,
    )
    .run(eventId, accountId, label, new Date().toISOString());
  return { ok: true, label };
}

/**
 * Labels for the given events, for THIS account only — another
 * account's labels never appear, even for the same event id.
 */
export async function getClientLabels(
  accountId: string,
  eventIds: string[],
): Promise<Map<string, string>> {
  if (eventIds.length === 0) return new Map();
  const db = await getDb();
  const placeholders = eventIds.map(() => "?").join(", ");
  const found = rows<{ event_id: string; label: string }>(
    await db
      .prepare(
        `SELECT event_id, label FROM event_client_labels
         WHERE owner_account_id = ? AND event_id IN (${placeholders})`,
      )
      .all(accountId, ...eventIds),
  );
  return new Map(found.map((r) => [r.event_id, r.label]));
}
