/**
 * Guests — import, review, dashboard views.
 *
 * A guest is created in status INVITED with a private token and a unique
 * entry code. Guests who arrive through the general link are created with
 * source 'general' and approved = 0; the host approves them (or removes
 * them, which releases their seats) from the dashboard.
 */
import { getDb, row, rows, withTransaction, nowIso } from "./db";
import { newEntryCode, newId, newToken } from "./tokens";
import { sanitizeText } from "./sanitize";
import type { Guest, GuestView } from "./types";
import { getEvent } from "./events";

export interface GuestRowInput {
  name: string;
  partySize: number;
  group?: string | null;
}

export function saveGuests(
  eventId: string,
  inputRows: GuestRowInput[],
): Guest[] {
  const event = getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const created: Guest[] = [];
  withTransaction((tx) => {
    const insert = tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
    );
    for (const r of inputRows) {
      const name = sanitizeText(r.name, 80);
      if (!name) continue;
      const id = newId();
      const token = newToken();
      // Entry codes must be unique; regenerate on the (astronomically
      // unlikely) collision instead of failing the whole import.
      let entryCode = newEntryCode(event.name);
      for (let tries = 0; tries < 5; tries++) {
        const clash = tx
          .prepare(`SELECT 1 FROM guests WHERE entry_code = ?`)
          .get(entryCode);
        if (!clash) break;
        entryCode = newEntryCode(event.name);
      }
      insert.run(
        id,
        eventId,
        name,
        Math.max(1, Math.min(20, Math.floor(r.partySize) || 1)),
        token,
        entryCode,
        nowIso(),
      );
      const guest = getGuestById(id);
      if (guest) created.push(guest);
    }
  });
  return created;
}

export function registerGeneralGuest(
  eventId: string,
  rawName: string,
): Guest {
  const event = getEvent(eventId);
  if (!event) throw new Error("Event not found");
  if (event.linkMode !== "general" || !event.generalOpen) {
    throw new Error("General link is closed for this event");
  }
  const name = sanitizeText(rawName, 80);
  if (!name) throw new Error("Name is required");
  // Seat cap: the general link stops registering once the cap is reached.
  if (event.seatCap !== null) {
    const db = getDb();
    const count = row<{ c: number }>(
      db
        .prepare(`SELECT COUNT(*) AS c FROM guests WHERE event_id = ?`)
        .get(eventId),
    );
    if ((count?.c ?? 0) >= event.seatCap) {
      throw new Error("This event is full");
    }
  }
  const id = newId();
  const token = newToken();
  const entryCode = newEntryCode(event.name);
  getDb()
    .prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'general', 0, ?)`,
    )
    .run(id, eventId, name, token, entryCode, nowIso());
  const guest = getGuestById(id);
  if (!guest) throw new Error("Registration failed");
  return guest;
}

export function getGuestById(id: string): Guest | undefined {
  const db = getDb();
  const r = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM guests WHERE id = ?`).get(id),
  );
  return r ? mapGuest(r) : undefined;
}

export function getGuestByToken(token: string): Guest | undefined {
  const db = getDb();
  const r = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM guests WHERE token = ?`).get(token),
  );
  return r ? mapGuest(r) : undefined;
}

export function getGuestByEntryCode(code: string): Guest | undefined {
  const db = getDb();
  const r = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM guests WHERE entry_code = ?`).get(code),
  );
  return r ? mapGuest(r) : undefined;
}

export function listGuests(eventId: string): GuestView[] {
  const db = getDb();
  const guests = rows<Record<string, unknown>>(
    db
      .prepare(`SELECT * FROM guests WHERE event_id = ? ORDER BY created_at`)
      .all(eventId),
  ).map(mapGuest);
  const bookings = rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT b.guest_id, t.label AS table_label, t.kind AS table_kind, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN tables t ON t.id = s.table_id
         WHERE s.event_id = ?`,
      )
      .all(eventId),
  );
  const byGuest = new Map<
    string,
    { tableLabel: string; tableKind: "round" | "long" | "row"; seatLabel: string }[]
  >();
  for (const b of bookings) {
    const list = byGuest.get(b.guest_id as string) ?? [];
    list.push({
      tableLabel: b.table_label as string,
      tableKind: (b.table_kind as string) === "row" ? "row" : (b.table_kind as string) === "long" ? "long" : "round",
      seatLabel: b.seat_label as string,
    });
    byGuest.set(b.guest_id as string, list);
  }
  return guests.map((g) => ({ ...g, seats: byGuest.get(g.id) ?? [] }));
}

export function approveGuest(guestId: string): Guest {
  const db = getDb();
  db.prepare(`UPDATE guests SET approved = 1 WHERE id = ?`).run(guestId);
  const guest = getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

export function removeGuest(guestId: string): void {
  // Removing a guest releases their holds and bookings atomically.
  withTransaction((tx) => {
    tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE held_by_guest_id = ? OR booked_by_guest_id = ?`,
    ).run(guestId, guestId);
    tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    tx.prepare(`DELETE FROM guests WHERE id = ?`).run(guestId);
  });
}

export function markReminderSent(guestId: string): void {
  getDb()
    .prepare(`UPDATE guests SET reminder_sent_at = ? WHERE id = ?`)
    .run(nowIso(), guestId);
}

export function regenerateToken(guestId: string): Guest {
  const db = getDb();
  db.prepare(`UPDATE guests SET token = ? WHERE id = ?`).run(
    newToken(),
    guestId,
  );
  const guest = getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

export function mapGuest(r: Record<string, unknown>): Guest {
  return {
    id: r.id as string,
    eventId: r.event_id as string,
    name: r.name as string,
    partySize: r.party_size as number,
    token: (r.token as string | null) ?? null,
    entryCode: (r.entry_code as string | null) ?? null,
    status: r.status as Guest["status"],
    meal: (r.meal as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    mode: r.mode as Guest["mode"],
    source: r.source as Guest["source"],
    approved: (r.approved as number) === 1,
    reminderSentAt: (r.reminder_sent_at as string | null) ?? null,
    checkedInAt: (r.checked_in_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}
