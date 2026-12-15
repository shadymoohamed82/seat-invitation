/**
 * Guests — import, review, dashboard views (feature boundaries
 * row 4 (4B): moved verbatim from src/lib/guests.ts into the guests
 * feature; only the import paths below changed. The old path stays
 * as a registered legacy re-export shim. Server-only: this module
 * imports the database — client components must never import the
 * feature index that re-exports it (1d lesson).
 *
 * A guest is created in status INVITED with a private token and a unique
 * entry code. Guests who arrive through the general link are created with
 * source 'general' and approved = 0; the host approves them (or removes
 * them, which releases their seats) from the dashboard.
 */
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { newEntryCode, newId, newToken } from "@/lib/tokens";
import { sanitizeText } from "@/lib/sanitize";
import type { Guest, GuestView } from "@/lib/types";
import { getEvent } from "@/lib/events";
import { recordAudit, type AuditEntry } from "@/lib/audit";
import { assertGuestCapInTransaction } from "@/lib/shared/guest-cap";

export interface GuestRowInput {
  name: string;
  partySize: number;
  group?: string | null;
  phone?: string | null;
  /** v2.12 (Wave 3, Worker C): carry the VIP flag with the guest
   * (Duplicate only — fresh imports are never VIP). */
  isVip?: boolean;
  /** W2-08: meal hint from the paste, already validated against the
   * event's options by the import route. */
  meal?: string | null;
}

export async function saveGuests(
  eventId: string,
  inputRows: GuestRowInput[],
): Promise<Guest[]> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const created: Guest[] = [];
  await withTransaction(async (tx) => {
    // Access slice 3: cap asserted INSIDE the import transaction
    // (event row locked, billable seats counted) so racing imports
    // cannot both pass the draft hard cap. Draft crossing = named
    // refusal, whole import rolls back; published overflow =
    // admitted with reconcile audit in this same transaction.
    // Flag off = no-op, no read. Delta mirrors the clamp below.
    const deltaSeats = inputRows.reduce(
      (sum, r) => sum + (sanitizeText(r.name, 120)
        ? Math.max(1, Math.min(20, Math.floor(r.partySize) || 1))
        : 0),
      0,
    );
    await assertGuestCapInTransaction(tx, eventId, deltaSeats, "guest_import");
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
        const clash = await tx
          .prepare(`SELECT 1 FROM guests WHERE entry_code = ?`)
          .get(entryCode);
        if (!clash) break;
        entryCode = newEntryCode(event.name);
      }
      await insert.run(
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
      // v2.12 (Wave 3, Worker C): the VIP flag is set by a separate
      // UPDATE, only when asked — the INSERT must keep working on a
      // pre-007 database (the migration upgrade test builds guests
      // on a 000-only database before 007 applies, exactly as the
      // owner_account_id claim does with its own UPDATE).
      if (r.isVip) {
        await tx.prepare(`UPDATE guests SET is_vip = 1 WHERE id = ?`).run(id);
      }
      if (r.meal) {
        await tx.prepare(`UPDATE guests SET meal = ? WHERE id = ?`).run(sanitizeText(r.meal, 60), id);
      }
      const guest = await getGuestById(id);
      if (guest) created.push(guest);
    }
  });
  return created;
}

export async function registerGeneralGuest(
  eventId: string,
  rawName: string,
  family?: { partySize?: number; attending?: boolean },
): Promise<Guest> {
  // Wave 4 W4-04 family RSVP: on the ONE wedding link a household
  // replies together — how many are coming, or a kind "can't make
  // it" the couple sees as a declined family, not silence. Absent
  // family fields = the original single-guest registration.
  const partySize = Math.max(1, Math.min(20, Math.floor(family?.partySize ?? 1) || 1));
  const attending = family?.attending !== false;
  const name = sanitizeText(rawName, 120);
  if (!name) throw new Error("Name is required");
  const id = newId();
  const token = newToken();
  await withTransaction(async (tx) => {
    // Lock the event row, then judge link state + seat cap inside
    // the transaction (market-ops slice C): the old shape read
    // linkMode/generalOpen/seatCap and counted guests BEFORE the
    // transaction, so parallel households on the ONE shared link
    // all passed the cap together, a host closing the link raced
    // registrations already past the check, and the cap counted
    // ROWS — a family of five consumed one "seat". SQLite
    // serialises writers; Postgres needs the row lock (the
    // guest-cap/booking pattern). Flag-off assertGuestCap below
    // takes no lock, so this lock is the cap's only guard today.
    const ev = row<{
      name: string; link_mode: string; general_open: number; seat_cap: number | null;
    }>(
      await tx.prepare(
        tx.kind === "pg"
          ? `SELECT name, link_mode, general_open, seat_cap FROM events WHERE id = ? FOR UPDATE`
          : `SELECT name, link_mode, general_open, seat_cap FROM events WHERE id = ?`,
      ).get(eventId),
    );
    if (!ev) throw new Error("Event not found");
    if (ev.link_mode !== "general" || ev.general_open !== 1) {
      throw new Error("General link is closed for this event");
    }
    // Seat cap counts SEATS: party sizes of everyone not declined.
    // A declining household consumes none and is never refused by
    // a full hall — the couple still hears the "can't make it".
    if (attending && ev.seat_cap !== null) {
      const used = row<{ n: number | null }>(
        await tx.prepare(
          `SELECT SUM(party_size) AS n FROM guests
           WHERE event_id = ? AND status != 'DECLINED'`,
        ).get(eventId),
      );
      if (Number(used?.n ?? 0) + partySize > ev.seat_cap) {
        throw new Error("This event is full");
      }
    }
    // Access slice 3: a general-link guest on a published night
    // is admitted even past the pass cap (admit-and-reconcile,
    // audited here); cancelled/consumed refusals were already
    // answered calmly by the route gate. Delta is billable seats
    // (party size; a decline bills nothing).
    await assertGuestCapInTransaction(tx, eventId, attending ? partySize : 0, "general_link");
    // Entry codes must be unique; regenerate on collision instead
    // of failing the registration (saveGuests precedent).
    let entryCode = newEntryCode(ev.name);
    for (let tries = 0; tries < 5; tries++) {
      const clash = await tx
        .prepare(`SELECT 1 FROM guests WHERE entry_code = ?`)
        .get(entryCode);
      if (!clash) break;
      entryCode = newEntryCode(ev.name);
    }
    await tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'choose', 'general', 0, ?)`,
    ).run(id, eventId, name, partySize, token, entryCode, attending ? "INVITED" : "DECLINED", nowIso());
  });
  const guest = await getGuestById(id);
  if (!guest) throw new Error("Registration failed");
  return guest;
}

export async function getGuestById(id: string): Promise<Guest | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM guests WHERE id = ?`).get(id),
  );
  return r ? mapGuest(r) : undefined;
}

export async function getGuestByToken(token: string): Promise<Guest | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM guests WHERE token = ?`).get(token),
  );
  return r ? mapGuest(r) : undefined;
}

export async function getGuestByEntryCode(code: string): Promise<Guest | undefined> {
  const db = await getDb();
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM guests WHERE entry_code = ?`).get(code),
  );
  return r ? mapGuest(r) : undefined;
}

export async function listGuests(eventId: string): Promise<GuestView[]> {
  const db = await getDb();
  const guests = rows<Record<string, unknown>>(
    await db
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
    await db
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
    {
      tableLabel: string;
      tableKind: "round" | "long" | "row" | "square" | "oval";
      seatLabel: string;
    }[]
  >();
  for (const b of bookings) {
    const list = byGuest.get(b.guest_id as string) ?? [];
    // v2.28: pass the stored kind through — the old ternary
    // collapsed square/oval to "round", so a guest seated at a
    // square or oval table was shown a round table everywhere
    // GuestView renders the kind. Anything unrecognised stays
    // "round" (the pre-v2.28 shapes were only round/long/row).
    const kind = b.table_kind as string;
    list.push({
      tableLabel: b.table_label as string,
      tableKind:
        kind === "row" || kind === "long" || kind === "square" || kind === "oval"
          ? kind
          : "round",
      seatLabel: b.seat_label as string,
    });
    byGuest.set(b.guest_id as string, list);
  }
  // Door mode (full-team round, Phase 2, design §5): how each
  // guest entered — the FIRST check-in row's method, by received_at
  // (a second attempt writes another row with the second attempt's
  // method, which must not overwrite the first). The query lives
  // here, not in checkin.ts: checkin.ts imports getGuestById from
  // this file, so importing it back would be a cycle. A database
  // migrated with only 000 has no method column — the query throws
  // and the honest answer is "unknown for everyone" (null), never
  // a guessed method.
  const methodByGuest = new Map<string, string>();
  try {
    const methodRows = rows<{ guest_id: string; method: string | null }>(
      await db
        .prepare(
          `SELECT ce.guest_id, ce.method FROM checkin_events ce
           JOIN guests g ON g.id = ce.guest_id
           WHERE g.event_id = ? AND ce.method IS NOT NULL
           ORDER BY ce.received_at ASC, ce.id ASC`,
        )
        .all(eventId),
    );
    for (const r of methodRows) {
      if (!methodByGuest.has(r.guest_id) && r.method) {
        methodByGuest.set(r.guest_id, r.method);
      }
    }
  } catch {
    // Pre-013 database: no method column — unknown, not guessed.
  }
  return guests.map((g) => ({
    ...g,
    seats: byGuest.get(g.id) ?? [],
    checkinMethod: (methodByGuest.get(g.id) as GuestView["checkinMethod"]) ?? null,
  }));
}

export async function approveGuest(guestId: string): Promise<Guest> {
  const db = await getDb();
  await db.prepare(`UPDATE guests SET approved = 1 WHERE id = ?`).run(guestId);
  const guest = await getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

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

/** Store a guest's answers to the host's custom questions (v2.5, A4). */
export async function updateGuestAnswers(
  guestId: string,
  answers: Record<string, string>,
): Promise<void> {
  await (await getDb()).prepare(`UPDATE guests SET answers = ? WHERE id = ?`)
    .run(JSON.stringify(answers), guestId);
}

/** Set (or clear) a guest's phone number (v2.5, A13/A14). */
export async function setGuestPhone(guestId: string, phone: string | null): Promise<Guest> {
  await (await getDb()).prepare(`UPDATE guests SET phone = ? WHERE id = ?`)
    .run(phone ? sanitizeText(phone, 20) : null, guestId);
  const guest = await getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

export async function markReminderSent(guestId: string): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE guests SET reminder_sent_at = ?, reminder_count = reminder_count + 1 WHERE id = ?`)
    .run(nowIso(), guestId);
}

/** HN1: the host tapped WhatsApp to send this guest's invite. First
 *  tap stamps; later taps keep the first honest date. Records the
 *  host's tap only — nothing is sent by the product, ever. */
export async function markInviteSent(guestId: string): Promise<void> {
  await (await getDb()).prepare(
    `UPDATE guests SET invite_sent_at = COALESCE(invite_sent_at, ?) WHERE id = ?`)
    .run(nowIso(), guestId);
}

/** HN1: the guest opened their own link (beacon from the invite page,
 *  once per mount). Throttled to one count per 30 minutes so polls and
 *  refreshes never inflate it. Host-only fact: "link opened", and the
 *  UI never claims the guest read anything. */
export async function recordLinkOpened(guestId: string): Promise<void> {
  const now = nowIso();
  const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
  await (await getDb()).prepare(
    `UPDATE guests SET link_opened_at = COALESCE(link_opened_at, ?),
       link_last_opened_at = ?, link_open_count = link_open_count + 1
     WHERE id = ? AND (link_last_opened_at IS NULL OR link_last_opened_at < ?)`)
    .run(now, now, guestId, cutoff);
}

/**
 * ATLAS W2-11 — revoke a forwarded guest link from the Guests row.
 *
 * One transaction rotates BOTH credentials the forwarded copy
 * carries: the invitation token (the link itself) and the entry
 * code (the QR a stranger could screenshot). The old link then
 * answers the calm invalid-link state with no event data — every
 * invite route gates on getGuestByToken — and the old code is
 * unknown at the door and to resend-my-link. The guest keeps their
 * status, meal, party size and booked seats; only an unconfirmed
 * seat HOLD is released, because whoever placed it can no longer
 * confirm it. The returned guest carries the fresh link/code: the
 * host copies and sends it themselves — nothing is ever sent
 * automatically. The audit row is written inside the same
 * transaction (getDb() returns the tx adapter there), so a revoke
 * can never land unaudited; its detail names the guest, never a
 * credential. A demo sample guest has no link to revoke and is
 * refused by the route before this is called.
 */
export async function revokeGuestLink(
  guestId: string,
  actor: AuditEntry["actor"],
): Promise<Guest> {
  let eventId = "";
  await withTransaction(async (tx) => {
    const guestRow = row<Record<string, unknown>>(
      await tx.prepare(`SELECT * FROM guests WHERE id = ?`).get(guestId),
    );
    if (!guestRow) throw new Error("Guest not found");
    eventId = guestRow.event_id as string;
    const eventRow = row<{ name: string }>(
      await tx.prepare(`SELECT name FROM events WHERE id = ?`).get(eventId),
    );
    // Entry codes must stay unique; regenerate on collision, the
    // same loop saveGuests uses at import.
    let entryCode = newEntryCode(eventRow?.name ?? "");
    for (let tries = 0; tries < 5; tries++) {
      const clash = await tx
        .prepare(`SELECT 1 FROM guests WHERE entry_code = ? AND id != ?`)
        .get(entryCode, guestId);
      if (!clash) break;
      entryCode = newEntryCode(eventRow?.name ?? "");
    }
    await tx
      .prepare(`UPDATE guests SET token = ?, entry_code = ? WHERE id = ?`)
      .run(newToken(), entryCode, guestId);
    await tx
      .prepare(
        `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL
         WHERE held_by_guest_id = ? AND status = 'HELD'`,
      )
      .run(guestId);
    await recordAudit(
      eventId,
      "guest_link_revoked",
      actor,
      `Guest link revoked: ${guestRow.name as string}`,
    );
  });
  const guest = await getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

/**
 * Legacy name for the same operation. Kept so no caller can rotate
 * a token without the entry code and the audit row — there is no
 * unaudited back door around revokeGuestLink.
 */
export async function regenerateToken(
  guestId: string,
  actor: AuditEntry["actor"] = "host",
): Promise<Guest> {
  return revokeGuestLink(guestId, actor);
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
    // v2.12 (Wave 3, Worker C): a database migrated with only 000
    // (migration tests) has no such column — SELECT * simply omits
    // it, so false is the honest read there (same pattern as
    // ownerAccountId on the event).
    isVip: (r.is_vip as number | null) === 1,
    // Living Demo (migration 020): a database migrated with only
    // 019 or earlier has no such column — SELECT * simply omits
    // it, so false is the honest read there (the is_vip precedent).
    isSample: (r.is_sample as number | null) === 1,
    source: r.source as Guest["source"],
    isWalkin: (r.is_walkin as number | null) === 1,
    waitlistAt: (r.waitlist_at as string | null) ?? null,
    approved: (r.approved as number) === 1,
    reminderSentAt: (r.reminder_sent_at as string | null) ?? null,
    inviteSentAt: (r.invite_sent_at as string | null) ?? null,
    linkOpenedAt: (r.link_opened_at as string | null) ?? null,
    linkOpenCount: (r.link_open_count as number | null) ?? 0,
    reminderCount: (r.reminder_count as number | null) ?? 0,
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
export async function findGuestForResend(req: ResendRequest): Promise<Guest | undefined> {
  const db = await getDb();
  const name = req.name.trim();
  if (!name) return undefined;
  if (req.entryCode) {
    const guest = await getGuestByEntryCode(req.entryCode.trim().toUpperCase());
    if (!guest) return undefined;
    // Name must match (case-insensitive, trimmed) — the code alone
    // is not enough to hand out a link to a different name.
    if (guest.name.trim().toLowerCase() !== name.toLowerCase()) return undefined;
    return guest;
  }
  if (req.phone && req.eventId) {
    const found = row<Record<string, unknown>>(
      await db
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
export async function recordLinkResend(guest: Guest, method: "entry-code" | "phone"): Promise<string> {
  await (await getDb()).prepare(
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
export async function listLinkResends(eventId: string): Promise<LinkResendRecord[]> {
  const db = await getDb();
  return rows<Record<string, unknown>>(
    await db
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
