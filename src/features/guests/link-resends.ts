/* Link-resend audit rows: host-visible record of a guest asking
 * for their invitation link again. Guest-initiated recovery,
 * never automatic sending — the host resends themselves. */
import { getDb, row, rows, nowIso } from "@/lib/db";
import { newId } from "@/lib/tokens";
import type { Guest } from "@/lib/types";
import { mapGuest } from "./guest-map";

async function currentGuest(id: string): Promise<Guest | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM guests WHERE id = ?`).get(id),
  );
  return r ? mapGuest(r) : undefined;
}

/**
 * Record a resend (host-visible). Returns the invite path ONLY for
 * the entry-code proof, whose code is a secret credential; the
 * phone proof is identifiers anyone may know, so it returns null
 * by construction — no caller can leak the bearer link by
 * forwarding this return value. The guest is re-read first: a
 * snapshot from another event (or a deleted guest) records
 * nothing, and a snapshot whose token no longer matches the
 * current row (link revoked/rotated since lookup) yields no path,
 * so proving a revoked code never hands out the fresh link. The
 * request itself is still recorded for the host in that case.
 * A repeat ask by the same guest+method within an hour refreshes
 * the one audit row instead of duplicating it (double-tap/retry
 * and phone-path spam stay one host-visible ask); the entry-code
 * path is returned on every ask regardless.
 */
export async function recordLinkResend(
  guest: Guest,
  method: "entry-code" | "phone",
): Promise<string | null> {
  const current = await currentGuest(guest.id);
  if (!current || current.eventId !== guest.eventId) return null;
  const db = await getDb();
  const now = nowIso();
  const cutoff = new Date(Date.now() - 60 * 60_000).toISOString();
  const recent = row<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT id FROM guest_link_resends
         WHERE event_id = ? AND guest_id = ? AND method = ? AND requested_at >= ?
         ORDER BY requested_at DESC LIMIT 1`,
      )
      .get(current.eventId, current.id, method, cutoff),
  );
  if (recent) {
    await db
      .prepare(`UPDATE guest_link_resends SET requested_at = ? WHERE id = ?`)
      .run(now, recent.id as string);
  } else {
    await db
      .prepare(
        `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(newId(), current.eventId, current.id, method, now);
  }
  if (method !== "entry-code" || !current.token || current.token !== guest.token) {
    return null;
  }
  return `/invite/${current.token}`;
}

export interface LinkResendRecord {
  guestId: string;
  guestName: string;
  method: string;
  requestedAt: string;
}

/**
 * Host-visible list of resend requests for an event: newest 50,
 * explicit columns only (never token/entry-code/phone), and the
 * guest join is tenant-scoped so a corrupt cross-event row can
 * never surface another event's guest name to this host.
 */
export async function listLinkResends(eventId: string): Promise<LinkResendRecord[]> {
  const db = await getDb();
  return rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT r.guest_id, r.method, r.requested_at, g.name AS guest_name
         FROM guest_link_resends r
         JOIN guests g ON g.id = r.guest_id AND g.event_id = r.event_id
         WHERE r.event_id = ? ORDER BY r.requested_at DESC LIMIT 50`,
      )
      .all(eventId),
  ).map((r) => ({
    guestId: r.guest_id as string,
    guestName: (r.guest_name as string) ?? "Removed guest",
    method: r.method as string,
    requestedAt: r.requested_at as string,
  }));
}
