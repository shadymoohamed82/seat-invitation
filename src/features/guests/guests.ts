/**
 * Guests — import, review, dashboard views (row 4 (4B), moved from
 * src/lib/guests.ts; the old path is a legacy re-export shim).
 * Server-only: imports the database. A guest starts INVITED with a
 * private token + unique entry code; general-link guests start
 * source 'general'. RSVP is instant by default (settled
 * 2026-12-22): they are approved straight away unless the
 * organizer opted into the approval queue (pick_mode 'approval'),
 * in which case approved = 0 waits for the host. A decline never
 * waits — "can't make it" needs nobody's approval.
 */
import { getDb, row, rows, withTransaction, nowIso } from "@/lib/db";
import { newId } from "@/lib/tokens";
import {
  allocateGuestCredentials,
  applyGuestCredentials,
  claimNextGuestCredentialVersions,
  entryCodeLookupCandidates,
  lazyBackfillGuestHashes,
  tokenLookupHash,
} from "@/lib/guest-credentials";
import { sanitizeText } from "@/lib/sanitize";
import type { Guest, GuestView } from "@/lib/types";
import { getEvent } from "@/lib/events";
import { recordAudit, type AuditEntry } from "@/lib/audit";
import { assertGuestCapInTransaction } from "@/lib/shared/guest-cap";
import { isHallSectionId, type HallSectionId } from "@/lib/shared/hall-sections";
import { emitGuestRsvpDeclined } from "@/lib/automation/agent-events-domain";
import { canonicalPhone, normalizeEntryCode, storedPhone } from "@/lib/shared/input-normalize";
import { normalizeSearchText } from "@/lib/shared/guest-filter";
import { assertGeneralNameNotReplied } from "./guest-rename";
import { mapGuest } from "./guest-map";
import {
  findImportReplay,
  type GuestImportOperation,
  type SaveGuestsOutcome,
} from "./guest-import-operation";
export type { GuestImportOperation, SaveGuestsOutcome } from "./guest-import-operation";
export { mapGuest } from "./guest-map";
export { renameGuest, AlreadyRepliedError } from "./guest-rename";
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
  /** E11: the separated hall this guest belongs to (host-assigned). */
  sectionId?: HallSectionId | null;
}

export async function saveGuests(eventId: string, inputRows: GuestRowInput[]): Promise<Guest[]> {
  return (await saveGuestsInternal(eventId, inputRows, null)).guests;
}

/** Idempotent import (Design46): retry replays, never duplicates.
 * Replay check + row-key stamp live in guest-import-operation.ts,
 * inside this transaction. */
export async function saveGuestsIdempotent(
  eventId: string, inputRows: GuestRowInput[], operation: GuestImportOperation,
): Promise<SaveGuestsOutcome> {
  return saveGuestsInternal(eventId, inputRows, operation);
}

async function saveGuestsInternal(
  eventId: string,
  inputRows: GuestRowInput[],
  operation: GuestImportOperation | null,
): Promise<SaveGuestsOutcome> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const created: Guest[] = [];
  let outcome: SaveGuestsOutcome = { guests: created, replayed: false, conflict: false };
  await withTransaction(async (tx) => {
    if (operation) {
      const replay = await findImportReplay(tx, eventId, inputRows, operation);
      if (replay) {
        outcome = replay;
        return;
      }
    }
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
    // Derived credentials (052) land via applyGuestCredentials
    // after the base insert (pre-052 migration-test schemas have no
    // credential columns to name here).
    const insert = tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, status, mode, source, approved, phone, group_name, created_at)
       VALUES (?, ?, ?, ?, 'INVITED', 'choose', 'private', 1, ?, ?, ?)`,
    );
    for (let rowIndex = 0; rowIndex < inputRows.length; rowIndex++) {
      const r = inputRows[rowIndex];
      const name = sanitizeText(r.name, 120);
      if (!name) continue;
      const id = newId();
      const cred = await allocateGuestCredentials(tx, {
        guestId: id, eventName: event.name,
      });
      await insert.run(
        id,
        eventId,
        name,
        Math.max(1, Math.min(20, Math.floor(r.partySize) || 1)),
        storedPhone(r.phone),
        r.group ? sanitizeText(r.group, 40) : null,
        nowIso(),
      );
      await applyGuestCredentials(tx, id, cred);
      // Design46 receipt on the guest row (053), same transaction;
      // separate UPDATE like is_vip, so pre-053 INSERTs still work.
      if (operation) {
        await tx.prepare(`UPDATE guests SET import_operation_key = ? WHERE id = ?`)
          .run(operation.rowKeys[rowIndex], id);
      }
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
      if (r.sectionId) {
        if (!event.hallSections) throw new Error("This event has no separated halls — turn them on in Settings first.");
        if (!isHallSectionId(r.sectionId)) throw new Error("A guest's hall must be men or women.");
        await tx.prepare(`UPDATE guests SET section_id = ? WHERE id = ?`).run(r.sectionId, id);
      }
      const guest = await getGuestById(id);
      if (guest) created.push(guest);
    }
  });
  return outcome;
}

export async function registerGeneralGuest(
  eventId: string,
  rawName: string,
  family?: { partySize?: number; attending?: boolean; sectionId?: HallSectionId | null; confirmDistinct?: boolean },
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
      name: string; link_mode: string; general_open: number;
      seat_cap: number | null; pick_mode: string | null;
    }>(
      await tx.prepare(
        tx.kind === "pg"
          ? `SELECT name, link_mode, general_open, seat_cap, pick_mode FROM events WHERE id = ? FOR UPDATE`
          : `SELECT name, link_mode, general_open, seat_cap, pick_mode FROM events WHERE id = ?`,
      ).get(eventId),
    );
    if (!ev) throw new Error("Event not found");
    if (ev.link_mode !== "general" || ev.general_open !== 1) {
      throw new Error("General link is closed for this event");
    }
    if (!family?.confirmDistinct) await assertGeneralNameNotReplied(tx, eventId, name);
    // E11: separated halls — the guest chooses their hall on the
    // general link (the couple sends each hall its own link, but a
    // shared link must still land each guest in exactly one hall).
    const event = await getEvent(eventId);
    if (event?.hallSections && attending && !isHallSectionId(family?.sectionId)) {
      throw new Error("Please choose your hall — men's hall or women's hall.");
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
    const cred = await allocateGuestCredentials(tx, {
      guestId: id, eventName: ev.name,
    });
    // Instant by default, approval only when the organizer opted
    // in (pick_mode 'approval' — the same dial Studio/Settings
    // name "Replies: confirmed straight away / you confirm each
    // one"). Read under the event-row lock above, so a dial flip
    // racing this registration is judged on one truth. A decline
    // is always approved: it waits for nobody and never enters
    // the approval queue.
    const approved = !attending || ev.pick_mode !== "approval" ? 1 : 0;
    await tx.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, status, mode, source, approved, created_at)
       VALUES (?, ?, ?, ?, ?, 'choose', 'general', ?, ?)`,
    ).run(id, eventId, name, partySize,
      attending ? "INVITED" : "DECLINED", approved, nowIso());
    await applyGuestCredentials(tx, id, cred);
    if (isHallSectionId(family?.sectionId)) {
      await tx.prepare(`UPDATE guests SET section_id = ? WHERE id = ?`).run(family.sectionId, id);
    }
    // Automation emit (off by default): a declining household is
    // born DECLINED — that registration IS the decline transition.
    // An attending household is INVITED (approved straight away
    // in instant mode, waiting in approval mode), not confirmed;
    // its confirm emits later through confirmBooking.
    if (!attending) await emitGuestRsvpDeclined(eventId, id);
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
  // Hash-first (derived + backfilled legacy). The plaintext branch
  // is the named transition fallback: a legacy link must keep
  // working before the operator sets the pepper / backfill runs.
  // Phase-2 contract deletes it with the plaintext columns.
  let r: Record<string, unknown> | undefined;
  try {
    r = row<Record<string, unknown>>(
      await db.prepare(`SELECT * FROM guests WHERE token_hash = ?`)
        .get(tokenLookupHash(token)),
    );
  } catch {
    r = undefined; // pre-052 schema: plaintext branch below
  }
  if (!r) {
    r = row<Record<string, unknown>>(
      await db.prepare(`SELECT * FROM guests WHERE token = ?`).get(token),
    );
    if (r) await lazyBackfillGuestHashes(r);
  }
  return r ? mapGuest(r) : undefined;
}

export async function getGuestByEntryCode(code: string): Promise<Guest | undefined> {
  const db = await getDb();
  const canonical = normalizeEntryCode(code) ?? code;
  try {
    for (const hash of entryCodeLookupCandidates(canonical)) {
      const r = row<Record<string, unknown>>(
        await db.prepare(`SELECT * FROM guests WHERE entry_code_hash = ?`).get(hash),
      );
      if (r) return mapGuest(r);
    }
  } catch {
    // pre-052 schema: plaintext branch below
  }
  // Transition fallback (see getGuestByToken): legacy plaintext
  // verify, then lazy-backfill the peppered hash.
  const r = row<Record<string, unknown>>(
    await db.prepare(`SELECT * FROM guests WHERE entry_code = ?`).get(canonical),
  );
  if (r) await lazyBackfillGuestHashes(r);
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
  // Tenant-scoped joins (link-resends / seat-pick precedent):
  // composite FKs (010/011) refuse cross-event rows today, but a
  // corrupt or pre-composite-FK legacy row must never surface a
  // foreign guest's booking or a foreign table's label/kind to
  // this event's host — the guest simply reads as unseated and
  // can be reassigned. guests/tables/seats event_id all exist
  // since 000, so this stays valid on pre-010 schemas (unlike
  // bookings.event_id, which must not be named here). No LIMIT:
  // this is the host's complete guest list; a silent cap would
  // drop guests, and the one event bounds the read.
  const bookings = rows<Record<string, unknown>>(
    await db
      .prepare(
        `SELECT b.guest_id, t.label AS table_label, t.kind AS table_kind, s.label AS seat_label
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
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

// Check10 slice B: removal/restore/tombstone live in
// guest-removal.ts; re-exported, public surface unchanged.
export {
  getDeletedGuestByToken,
  removeGuest,
  restoreGuest,
} from "./guest-removal";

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
    .run(storedPhone(phone), guestId);
  const guest = await getGuestById(guestId);
  if (!guest) throw new Error("Guest not found");
  return guest;
}

// Final-A ratchet: contact stamps live in guest-contact-stamps.ts;
// re-exported, public surface unchanged.
export {
  markInviteSent,
  markReminderSent,
  recordLinkOpened,
} from "./guest-contact-stamps";

/**
 * ATLAS W2-11 — revoke a forwarded guest link: one transaction
 * rotates BOTH credentials (token + entry code), releases only an
 * unconfirmed hold, keeps status/meal/seats, audits in-transaction
 * (detail names the guest, never a credential). The host sends the
 * fresh link themselves — nothing is ever sent automatically.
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
    // Rotate by version bump under the current pepper; plaintext
    // columns are cleared so a rotated legacy guest leaves the
    // transition set immediately. The bump is claimed atomically
    // in the row (increment + RETURNING), never read-then-+1 in
    // JS: two concurrent revokes must mint two different
    // credentials, each killing the previous — read-modify-write
    // minted the same token twice and the second revoke
    // invalidated nothing.
    const next = await claimNextGuestCredentialVersions(tx, guestId, {
      tokenVersion: Number(guestRow.token_version ?? 0),
      codeVersion: Number(guestRow.code_version ?? 0),
    });
    const cred = await allocateGuestCredentials(tx, {
      guestId,
      eventName: eventRow?.name ?? "",
      tokenVersion: next.tokenVersion,
      codeVersion: next.codeVersion,
      excludeGuestId: guestId,
    });
    await applyGuestCredentials(tx, guestId, cred);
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


/* v2.6 (P0-3) — "resend my link": the guest recovers their own
 * link by name + entry code (or phone); every resend is recorded
 * for the host. Guest-initiated recovery, never automatic sending. */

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
  // Name compares folded (ة/ه, ي/ى, diacritics, case, extra spaces —
  // the guest-search folding): a guest re-typing their own name on
  // another keyboard is still themselves. The code/phone remains
  // the proof; folding only forgives spelling dress.
  const nameKey = normalizeSearchText(req.name);
  if (!nameKey) return undefined;
  const nameMatches = (guest: Guest) =>
    normalizeSearchText(guest.name) === nameKey;
  if (req.entryCode) {
    const code = normalizeEntryCode(req.entryCode);
    if (!code) return undefined;
    const guest = await getGuestByEntryCode(code);
    if (!guest || !nameMatches(guest)) return undefined;
    return guest;
  }
  if (req.phone && req.eventId) {
    // Phone compares canonical on BOTH sides, so a legacy row
    // stored as "0100 123 4567" matches "+20 100 123 4567" typed
    // today (and Arabic digits either way). Exact-string SQL used
    // to fail every differently-dressed number silently.
    const wanted = canonicalPhone(req.phone);
    if (!wanted) return undefined;
    // Projection: matching needs only id/name/phone — the old
    // SELECT * loaded every phoned guest's token, entry code and
    // answers to find one. Naming phone adds no schema dependency
    // (the WHERE already names it). The full row loads once,
    // below, for the unique winner only.
    const candidates = rows<{ id: string; name: string; phone: string | null }>(
      await db
        .prepare(
          `SELECT id, name, phone FROM guests WHERE event_id = ? AND phone IS NOT NULL`,
        )
        .all(req.eventId),
    ).filter(
      (guest) =>
        guest.phone !== null &&
        canonicalPhone(guest.phone) === wanted &&
        normalizeSearchText(guest.name) === nameKey,
    );
    // Two different guests, same phone + folded name: ambiguous —
    // hand out neither link rather than the wrong person's.
    return candidates.length === 1 ? getGuestById(candidates[0].id) : undefined;
  }
  return undefined;
}

export { recordLinkResend, listLinkResends, type LinkResendRecord } from "./link-resends";
