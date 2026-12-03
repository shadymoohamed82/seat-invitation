/**
 * Keep-apart rules (v2.6, P1-3).
 *
 * The host marks pairs of guests who must not share a table. The rule
 * is enforced on EVERY path that puts a guest at a table — suggestions,
 * auto-seat (suggestions), host assign, guest self-pick (hold), and
 * guest seat changes — never in just one of them. A refused pick says
 * why ("those two guests must not sit at the same table — ask the
 * host"), it never silently allows it. Rules are visible on the
 * dashboard (listKeepApart) and removable (removeKeepApart).
 *
 * Pairs are symmetric: (A, B) is the same rule as (B, A). A guest
 * cannot be kept apart from themselves, and the same pair cannot be
 * added twice.
 */
import { getDb, row, rows, withTransaction, nowIso } from "./db";
import { newId } from "./tokens";
import { getGuestById } from "./guests";

export interface KeepApartRule {
  id: string;
  eventId: string;
  guestAId: string;
  guestAName: string;
  guestBId: string;
  guestBName: string;
}

export async function addKeepApart(eventId: string, guestAId: string, guestBId: string): Promise<KeepApartRule> {
  if (guestAId === guestBId) {
    throw new Error("A guest cannot be kept apart from themselves.");
  }
  const a = await getGuestById(guestAId);
  const b = await getGuestById(guestBId);
  if (!a || a.eventId !== eventId || !b || b.eventId !== eventId) {
    throw new Error("Both guests must belong to this event.");
  }
  const db = await getDb();
  const existing = row<{ id: string }>(
    await db
      .prepare(
        `SELECT id FROM keep_apart WHERE event_id = ?
         AND ((guest_a_id = ? AND guest_b_id = ?) OR (guest_a_id = ? AND guest_b_id = ?))`,
      )
      .get(eventId, guestAId, guestBId, guestBId, guestAId),
  );
  if (existing) {
    throw new Error("Those two guests are already kept apart.");
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
  ).run(id, eventId, guestAId, guestBId);
  return { id, eventId, guestAId, guestAName: a.name, guestBId, guestBName: b.name };
}

export async function removeKeepApart(eventId: string, ruleId: string): Promise<boolean> {
  const db = await getDb();
  return (
    (await db
      .prepare(`DELETE FROM keep_apart WHERE id = ? AND event_id = ?`)
      .run(ruleId, eventId)).changes > 0
  );
}

export async function listKeepApart(eventId: string): Promise<KeepApartRule[]> {
  const db = await getDb();
  const found = rows<Record<string, unknown>>(
    await db
      .prepare(`SELECT * FROM keep_apart WHERE event_id = ? ORDER BY id`)
      .all(eventId),
  );
  return await Promise.all(
    found.map(async (r) => {
      const a = await getGuestById(r.guest_a_id as string);
      const b = await getGuestById(r.guest_b_id as string);
      return {
        id: r.id as string,
        eventId: r.event_id as string,
        guestAId: r.guest_a_id as string,
        guestAName: a?.name ?? "Removed guest",
        guestBId: r.guest_b_id as string,
        guestBName: b?.name ?? "Removed guest",
      };
    }),
  );
}

/**
 * The guests `guestId` must not share a table with, in this event.
 * (Both directions of every pair, plus the guest's own id is never
 * in the set.)
 */
export async function keptApartFrom(eventId: string, guestId: string): Promise<string[]> {
  const db = await getDb();
  const found = rows<{ other: string }>(
    await db
      .prepare(
        `SELECT guest_b_id AS other FROM keep_apart WHERE event_id = ? AND guest_a_id = ?
         UNION SELECT guest_a_id AS other FROM keep_apart WHERE event_id = ? AND guest_b_id = ?`,
      )
      .all(eventId, guestId, eventId, guestId),
  );
  return found.map((r) => r.other);
}

/**
 * Would seating `guestId` at `tableId` break a keep-apart rule?
 * A table "holds" a guest when they have a BOOKED seat there, or a
 * live HELD seat there. Expired holds do not count (sweepExpiredHolds
 * runs on reads; the check also ignores expired holds explicitly).
 */
export async function tableViolatesKeepApart(eventId: string, tableId: string, guestId: string): Promise<boolean> {
  const others = await keptApartFrom(eventId, guestId);
  if (others.length === 0) return false;
  const db = await getDb();
  const placeholders = others.map(() => "?").join(",");
  const found = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats
         WHERE event_id = ? AND table_id = ?
           AND ((status = 'BOOKED' AND booked_by_guest_id IN (${placeholders}))
             OR (status = 'HELD' AND held_by_guest_id IN (${placeholders}) AND hold_expires_at > ?))`,
      )
      .get(eventId, tableId, ...others, ...others, nowIso()),
  );
  return (found?.n ?? 0) > 0;
}
