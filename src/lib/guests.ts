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
  phone?: string | null;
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
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, phone, group_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'INVITED', 'choose', 'private', 1, ?, ?, ?)`,
    );
    for (const r of inputRows) {
      const name = sanitizeText(r.name, 120);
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
        r.phone ? sanitizeText(r.phone, 20) : null,
        r.group ? sanitizeText(r.group, 40) : null,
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
  const name = sanitizeText(rawName, 120);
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
  // v2.5 (B): Arabic and Latin names were mixed in one creation-order
  // list. Guests are now grouped (groups first, in first-seen order,
  // ungrouped last) and sorted within a group with a bilingual
  // collator, so "أحمد" and "Ahmed" each read in order.
  const collator = new Intl.Collator(["ar", "en"], { sensitivity: "base" });
  const groupOrder = new Map<string, number>();
  for (const g of guests) {
    const key = g.group ?? "";
    if (!groupOrder.has(key)) groupOrder.set(key, groupOrder.size);
  }
  guests.sort((a, b) => {
    const ga = groupOrder.get(a.group ?? "") ?? 0;
    const gb = groupOrder.get(b.group ?? "") ?? 0;
    // Ungrouped ("") sorts last.
    const ra = a.group ? ga : Number.MAX_SAFE_INTEGER;
    const rb = b.group ? gb : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return collator.compare(a.name, b.name);
  });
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
  // v2.5 (B): the guest's link must say "removed by the host" (410),
  // not "Something went wrong" — so the removal writes a tombstone
  // with a full snapshot, in the same transaction. The snapshot is
  // what the dashboard's Undo restores (seats stay released: the
  // guest picks again from their link).
  withTransaction((tx) => {
    const guestRow = row<Record<string, unknown>>(
      tx.prepare(`SELECT * FROM guests WHERE id = ?`).get(guestId),
    );
    if (guestRow) {
      const eventRow = row<{ name: string }>(
        tx.prepare(`SELECT name FROM events WHERE id = ?`).get(guestRow.event_id as string),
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
        phone: guestRow.phone ?? null,
        group: guestRow.group_name ?? null,
        createdAt: guestRow.created_at,
      });
      tx.prepare(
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
    tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
       WHERE held_by_guest_id = ? OR booked_by_guest_id = ?`,
    ).run(guestId, guestId);
    tx.prepare(`DELETE FROM bookings WHERE guest_id = ?`).run(guestId);
    tx.prepare(`DELETE FROM guests WHERE id = ?`).run(guestId);
  });
}

/** Undo a removal: restore the guest from their tombstone snapshot
 * (v2.5, B). The guest comes back INVITED with their original token
 * and entry code — their old link works again — but with no seats:
 * the removal released them. Returns false when nothing can be restored. */
export function restoreGuest(guestId: string): boolean {
  const db = getDb();
  // json_extract is SQLite-only; on Postgres the bridge has no such
  // function, so the lookup scans the (small) tombstone table and
  // parses the snapshots in code — the same on both stores.
  const found = rows<Record<string, unknown>>(
    db.prepare(`SELECT * FROM deleted_guests`).all(),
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
  const event = getEvent(snap.eventId as string);
  if (!event) return false;
  withTransaction((tx) => {
    tx.prepare(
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
    tx.prepare(`DELETE FROM deleted_guests WHERE token = ?`).run(
      found.token as string,
    );
  });
  return true;
}

/** The tombstone for a removed guest's invitation token (410 screen). */
export function getDeletedGuestByToken(token: string): {
  eventId: string;
  eventName: string;
  guestName: string;
  deletedAt: string;
} | undefined {
  const r = row<Record<string, unknown>>(
    getDb()
      .prepare(`SELECT * FROM deleted_guests WHERE token = ?`)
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

/** Store a guest's answers to the host's custom questions (v2.5, A4). */
export function updateGuestAnswers(
  guestId: string,
  answers: Record<string, string>,
): void {
  getDb()
    .prepare(`UPDATE guests SET answers = ? WHERE id = ?`)
    .run(JSON.stringify(answers), guestId);
}

/** Set (or clear) a guest's phone number (v2.5, A13/A14). */
export function setGuestPhone(guestId: string, phone: string | null): Guest {
  getDb()
    .prepare(`UPDATE guests SET phone = ? WHERE id = ?`)
    .run(phone ? sanitizeText(phone, 20) : null, guestId);
  const guest = getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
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
  let answers: Record<string, string> | null = null;
  const rawAnswers = r.answers as string | null;
  if (rawAnswers) {
    try {
      answers = JSON.parse(rawAnswers) as Record<string, string>;
    } catch {
      answers = null;
    }
  }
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
    phone: (r.phone as string | null) ?? null,
    group: (r.group_name as string | null) ?? null,
    answers,
    accessRequest: (r.access_request as "entrance" | "step-free" | null) ?? null,
  };
}

/* ==================================================================
 * v2.6 (P0-3) — "resend my link".
 *
 * A guest who lost their link recovers it themselves, without the
 * host: by name + entry code (the code is the credential — it is
 * printed on nothing else and is unique per guest), or by name +
 * phone within one event. The link is returned to the guest who
 * proved the code; every resend is recorded (guest_link_resends) so
 * the host can see it on the dashboard. This is guest-initiated
 * recovery, NOT a background sender — nothing is ever sent
 * automatically; the guest reads their own link on screen.
 * ================================================================== */

export interface ResendRequest {
  /** Look the guest up by entry code (globally unique) + name. */
  entryCode?: string;
  /** Or by phone + name within one event. */
  eventId?: string;
  phone?: string;
  name: string;
}

/**
 * Find the guest for a resend. Returns null when nothing matches —
 * the caller answers the same "no invitation matches" either way, so
 * a wrong name cannot probe whether a code exists.
 */
export function findGuestForResend(req: ResendRequest): Guest | undefined {
  const db = getDb();
  const name = req.name.trim();
  if (!name) return undefined;
  if (req.entryCode) {
    const guest = getGuestByEntryCode(req.entryCode.trim().toUpperCase());
    if (!guest) return undefined;
    // Name must match (case-insensitive, trimmed) — the code alone
    // is not enough to hand out a link to a different name.
    if (guest.name.trim().toLowerCase() !== name.toLowerCase()) return undefined;
    return guest;
  }
  if (req.phone && req.eventId) {
    const found = row<Record<string, unknown>>(
      db
        .prepare(
          `SELECT * FROM guests WHERE event_id = ? AND phone = ?`,
        )
        .get(req.eventId, req.phone.trim()),
    );
    if (!found) return undefined;
    const guest = mapGuest(found);
    if (guest.name.trim().toLowerCase() !== name.toLowerCase()) return undefined;
    return guest;
  }
  return undefined;
}

/** Record a resend (host-visible) and return the guest's invite path. */
export function recordLinkResend(guest: Guest, method: "entry-code" | "phone"): string {
  getDb()
    .prepare(
      `INSERT INTO guest_link_resends (id, event_id, guest_id, method, requested_at) VALUES (?, ?, ?, ?, ?)`,
    )
    .run(newId(), guest.eventId, guest.id, method, nowIso());
  return `/invite/${guest.token}`;
}

export interface LinkResendRecord {
  guestId: string;
  guestName: string;
  method: string;
  requestedAt: string;
}

/** Host-visible list of resend requests for an event. */
export function listLinkResends(eventId: string): LinkResendRecord[] {
  const db = getDb();
  return rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT r.*, g.name AS guest_name FROM guest_link_resends r
         JOIN guests g ON g.id = r.guest_id
         WHERE r.event_id = ? ORDER BY r.requested_at DESC`,
      )
      .all(eventId),
  ).map((r) => ({
    guestId: r.guest_id as string,
    guestName: (r.guest_name as string) ?? "Removed guest",
    method: r.method as string,
    requestedAt: r.requested_at as string,
  }));
}
