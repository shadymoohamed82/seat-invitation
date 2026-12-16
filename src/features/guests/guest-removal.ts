/**
 * Guest removal / restore / tombstone — extracted verbatim from
 * guests.ts (check10 slice B, god-file split). guests.ts
 * re-exports this surface unchanged.
 */
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { assertGuestCapInTransaction } from "@/lib/shared/guest-cap";

export async function removeGuest(guestId: string): Promise<void> {
  // Removing a guest releases their holds and bookings atomically.
  // v2.5 (B): the guest's link must say "removed by the host" (410),
  // not "Something went wrong" — so the removal writes a tombstone
  // with a full snapshot, in the same transaction. The snapshot is
  // what the dashboard's Undo restores (seats stay released: the
  // guest picks again from their link).
  await withTransaction(async (tx) => {
    const guestRow = row<Record<string, unknown>>(
      await tx.prepare(`SELECT * FROM guests WHERE id = ?`).get(guestId),
    );
    if (guestRow) {
      const eventRow = row<{ name: string }>(
        await tx.prepare(`SELECT name FROM events WHERE id = ?`).get(guestRow.event_id as string),
      );
      const snapshot = JSON.stringify({
        id: guestRow.id,
        eventId: guestRow.event_id,
        name: guestRow.name,
        partySize: guestRow.party_size,
        token: guestRow.token,
        entryCode: guestRow.entry_code,
        status: guestRow.status,
        meal: guestRow.meal,
        note: guestRow.note,
        mode: guestRow.mode,
        source: guestRow.source,
        approved: guestRow.approved,
        // v2.12 (Wave 3, Worker C): the VIP flag rides in the
        // snapshot so Undo restores it; a pre-007 snapshot has no
        // such key and restores as non-VIP.
        isVip: (guestRow.is_vip as number | null) === 1,
        phone: guestRow.phone ?? null,
        group: guestRow.group_name ?? null,
        createdAt: guestRow.created_at,
      });
      await tx.prepare(
        `INSERT OR IGNORE INTO deleted_guests (token, event_id, event_name, guest_name, snapshot, deleted_at) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        guestRow.token as string | null,
        guestRow.event_id as string,
        eventRow?.name ?? "",
        guestRow.name as string,
        snapshot,
        nowIso(),
      );
    }
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE held_by_guest_id = ? OR booked_by_guest_id = ?`,
    ).run(guestId, guestId);
    // DF-76 (2026-12-06, FDE rehearsal): removing an ARRIVED guest
    // 500'd — checkin_events.guest_id REFERENCES guests(id) with NO
    // ON DELETE CASCADE (migration 000), so the DELETE FROM guests
    // below hit the FK while the guest's check-in rows still existed.
    // Delete those rows here, inside this same transaction, BEFORE
    // the guest row goes — the same explicit-delete pattern
    // deleteEvent (src/features/events/delete.ts) and
    // resetDemoEvent (src/features/events/demo.ts) already use for the whole event. No schema
    // change: adding ON DELETE CASCADE would need a table rebuild
    // migration on both SQLite and Postgres for a row the app can
    // already delete itself, and the explicit delete keeps the
    // removal's full order visible in one place. Every other table
    // naming a guest cascades already (bookings in 000; keep_apart,
    // seating_rules, guest_link_resends, seat_hold_requests in 010),
    // so checkin_events was the only gap — verified by the
    // sibling audit in tests/remove-arrived-guest-df76.test.ts.
    await tx.prepare(`DELETE FROM checkin_events WHERE guest_id = ?`).run(guestId);
    await tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    await tx.prepare(`DELETE FROM guests WHERE id = ?`).run(guestId);
  });
}

/** Undo a removal: restore the guest from their tombstone snapshot
 * (v2.5, B). The guest comes back INVITED with their original token
 * and entry code — their old link works again — but with no seats:
 * the removal released them. Returns false when nothing can be restored. */
export async function restoreGuest(guestId: string, eventId?: string): Promise<boolean> {
  const db = await getDb();
  // json_extract is SQLite-only; on Postgres the bridge has no such
  // function, so the lookup scans the (small) tombstone table and
  // parses the snapshots in code — the same on both stores.
  const found = rows<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM deleted_guests`).all(),
  ).find((r) => {
    try {
      return (JSON.parse(r.snapshot as string) as { id?: string }).id === guestId;
    } catch {
      return false;
    }
  });
  if (!found) return false;
  let snap: Record<string, unknown>;
  try {
    snap = JSON.parse(found.snapshot as string) as Record<string, unknown>;
  } catch {
    return false;
  }
  // Eng-B isolation: a caller that proved host access to ONE event
  // may only restore that event's guests. Without this scope the
  // restore route returned another event's full guest row (token,
  // entry code, phone) to any host — or to anyone via the demo.
  if (eventId !== undefined && snap.eventId !== eventId) return false;
  const event = await getEvent(snap.eventId as string);
  if (!event) return false;
  await withTransaction(async (tx) => {
    // Access slice 3: undoing a removal is a guest increase —
    // draft cap / cancelled / consumed refusals apply by name,
    // published overflow admits with reconcile audit.
    const restoreDelta = snap.status === "DECLINED" ? 0 : (snap.partySize as number);
    await assertGuestCapInTransaction(tx, snap.eventId as string, restoreDelta, "restore");
    await tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, phone, group_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INVITED', ?, ?, ?, ?, ?, ?)`,
    ).run(
      snap.id as string,
      snap.eventId as string,
      snap.name as string,
      snap.partySize as number,
      snap.token as string | null,
      snap.entryCode as string | null,
      snap.mode as string,
      snap.source as string,
      snap.approved as number,
      (snap.phone as string | null) ?? null,
      (snap.group as string | null) ?? null,
      snap.createdAt as string,
    );
    // v2.12 (Wave 3, Worker C): restore the VIP flag when the
    // snapshot carries it — separate UPDATE, only when set, so a
    // pre-007 database (no is_vip column) still restores.
    if (snap.isVip === true) {
      await tx.prepare(`UPDATE guests SET is_vip = 1 WHERE id = ?`).run(snap.id as string);
    }
    await tx.prepare(`DELETE FROM deleted_guests WHERE token = ?`).run(
      found.token as string,
    );
  });
  return true;
}

/** The tombstone for a removed guest's invitation token (410 screen). */
export async function getDeletedGuestByToken(token: string): Promise<{
  eventId: string;
  eventName: string;
  guestName: string;
  deletedAt: string;
} | undefined> {
  const r = row<Record<string, unknown>>(
    await (await getDb()).prepare(`SELECT * FROM deleted_guests WHERE token = ?`)
      .get(token),
  );
  if (!r) return undefined;
  return {
    eventId: r.event_id as string,
    eventName: r.event_name as string,
    guestName: r.guest_name as string,
    deletedAt: r.deleted_at as string,
  };
}
