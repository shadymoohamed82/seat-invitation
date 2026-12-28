/**
 * Seating engine (feature boundaries row 5, slice 5D; plan E8,
 * Group H) — moved from the events hub into the seating feature,
 * which owns tables/seats/bookings. The seating index exports
 * these for app routes/tests.
 *
 * The three writers share one rebuild seam (plan E8):
 * snapshotBookings(tx, eventId) + rebuildHallTables(tx, eventId,
 * layout) + repointBookings(tx, eventId, seatIds, booked), so
 * updateVenueLayout and changeEventVenue are thin wrappers
 * differing only in venue resolution + copy-on-write (D3).
 * updateVenueLayout now inserts through insertLayoutTables like
 * the other writers (D2 — its inline copy was byte-identical);
 * event creation reuses it too since slice 5F (exported on the
 * seating index, routed to the events feature through the
 * retained @/lib/venues shim — R3).
 * Venue -> layout resolution is the shared resolveVenueLayout
 * (D6, shared/venue-layout.ts). VENUE_LAYOUT_LOCKED_MESSAGE, the
 * dead constant beside isVenueLayoutLocked, is deleted at E8, not
 * moved (D-FB5): its text ("…the map is locked so nobody's seat
 * moves.") differs from the thrown literal ("…confirm the change
 * to move the map. Booked guests keep their seats…"), so the two
 * are NOT interchangeable without a copy decision — recorded in
 * the build report, not silently unified.
 *
 * Risk R-9: every split is along the existing transaction
 * boundaries only — each withTransaction callback below is intact
 * as a unit and the helpers run inside it on the same tx, in the
 * original statement order (rebuildHallTables' beforeInsert seam
 * exists so changeEventVenue's venue_id UPDATE keeps its exact
 * place between the deletes and the inserts). Copy-on-write and
 * FK delete order (bookings -> seats -> tables) are unchanged.
 *
 * Sibling wiring: getEvent via the @/lib/events shim (booking.ts
 * precedent, R3); venue registry + listTables via @/lib/venues
 * (siblings, R2; D-5-8). Call-time bindings — no events<->seating
 * value cycle (R-3).
 *
 * Server-only: imports the database — client components must
 * never import the seating index that re-exports this (1d lesson).
 */
import { getDb, row, rows, withTransaction, nowIso, type DbAdapter } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { recordAudit, type AuditEntry } from "@/lib/audit";
import { getTableColumns } from "@/lib/migrations";
import { validateCustomLayout } from "@/lib/shared/layout-generation";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import { resolveVenueLayout } from "@/lib/shared/venue-layout";
import { getEvent } from "@/lib/events";
import { listTables } from "./hall-reads";
import {
  cloneCustomVenue,
  getVenue,
  updateCustomVenueLayout,
} from "./venue-registry";
import { hasSeating, type Event, type TableSpec, type Venue } from "@/lib/types";

/** Phase 3 (M5): the seating toggle refusals — exact strings, so
 * the API maps them to stable codes (see KNOWN_PLAIN_ERRORS). */
export const SEATING_HAS_BOOKINGS_MESSAGE =
  "Guests already have seats — remove their seats first, then turn seating off.";
export const SEATING_NEEDS_HALL_MESSAGE =
  "Seating needs a hall — add a hall first.";

/**
 * Phase 3 (M5): the ONE place a venue layout becomes tables + seats
 * rows. updateVenueLayout, changeEventVenue and setEventSeating
 * (seating ON) share it, so "rebuild from the venue's layout" is
 * the same path in all three — never copies that can drift.
 * Returns "tableLabel:seatLabel" → seat id, which the remap
 * writers need to re-book guests.
 */
export async function insertLayoutTables(
  tx: DbAdapter,
  eventId: string,
  layout: TableSpec[],
): Promise<Map<string, string>> {
  // Materialisation is a geometry boundary: long-table length
  // derives from seats here even if a caller handed over a stale
  // hPct, so the stored tables are the hall every surface draws.
  layout = normalizeLayoutGeometry(layout);
  // Migration 046 tolerance (same rule as bookings.event_id /
  // section_id): writers must survive a pre-046 database — the
  // migration-upgrade tests materialise halls before 046 lands.
  // Without the column the table is written the old way (straight
  // unknown = curved drawing); 046 adds the column and later
  // rebuilds persist it. One columns read per materialisation.
  const hasStraight = (await getTableColumns(tx, "tables")).includes("straight");
  const insertTable = tx.prepare(
    hasStraight
      ? `INSERT INTO tables (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name, straight) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      : `INSERT INTO tables (id, event_id, label, kind, x, y, vip, scale, h_pct, orient, accessible, display_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertSeat = tx.prepare(
    `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
  );
  const seatIds = new Map<string, string>();
  for (const spec of layout) {
    const tableId = newId();
    await insertTable.run(
      tableId,
      eventId,
      spec.label,
      spec.kind,
      spec.x,
      spec.y,
      spec.vip ? 1 : 0,
      spec.scale ?? null,
      spec.hPct ?? null,
      spec.orient ?? null,
      spec.accessible ? 1 : 0,
      spec.displayName ?? null,
      ...(hasStraight ? [spec.straight ? 1 : 0] : []),
    );
    for (let i = 1; i <= spec.seats; i++) {
      const seatId = newId();
      await insertSeat.run(seatId, tableId, eventId, String(i));
      seatIds.set(`${spec.label}:${i}`, seatId);
    }
  }
  return seatIds;
}

/**
 * Is this event's map locked? (v2.3, §3.3) Locked once any guest has
 * booked — or holds — a seat: the map must not move under them. The
 * host can still change the event's name, date, meals and text.
 */
export async function isVenueLayoutLocked(eventId: string): Promise<boolean> {
  const db = await getDb();
  // Tenant-scoped join: bound on BOTH sides, so a corrupt or
  // pre-composite-FK booking on a foreign seat never locks this
  // hall. bookings.event_id is not named (absent pre-010).
  const bookings = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
         WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  if ((bookings?.n ?? 0) > 0) return true;
  const held = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status != 'FREE'`)
      .get(eventId),
  );
  return (held?.n ?? 0) > 0;
}

/** One booked seat, snapshotted before a rebuild deletes anything. */
interface BookedSeat {
  guest_id: string;
  meal: string | null;
  table_label: string;
  seat_label: string;
  guest_name: string;
}

/**
 * Snapshot every booking BEFORE deleting anything: guest, table
 * label, seat number, meal. Runs inside the caller's transaction;
 * the caller deletes bookings next (FK, no cascade — bookings
 * first, then seats, then tables: the v2.2.1 delete order).
 */
export async function snapshotBookings(tx: DbAdapter, eventId: string): Promise<BookedSeat[]> {
  // Tenant-scoped joins (seatLabels / guests precedent): bound on
  // BOTH sides, so a corrupt or pre-composite-FK booking naming a
  // foreign guest — or a seat naming a foreign table — is never
  // snapshotted, re-pointed or named as released in this event.
  // bookings.event_id is not named (absent on pre-010 schemas).
  return rows<Record<string, unknown>>(
    await tx
      .prepare(
        `SELECT b.guest_id, b.meal, t.label AS table_label, s.label AS seat_label, g.name AS guest_name
         FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
         JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
         WHERE s.event_id = ?`,
      )
      .all(eventId),
  ) as unknown as BookedSeat[];
}

/**
 * Replace the event's tables + seats with a fresh layout (all
 * FREE) inside the caller's transaction: seats deleted, tables
 * deleted, layout inserted. `beforeInsert` runs between the
 * deletes and the inserts — changeEventVenue's venue_id UPDATE
 * keeps its exact original place there (R-9 statement order).
 * Bookings are the caller's to delete first where the original
 * code did (the remap writers); setEventSeating ON never deletes
 * bookings and still does not.
 */
export async function rebuildHallTables(
  tx: DbAdapter,
  eventId: string,
  layout: TableSpec[],
  beforeInsert?: (tx: DbAdapter) => Promise<void>,
): Promise<Map<string, string>> {
  await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
  await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
  if (beforeInsert) await beforeInsert(tx);
  return insertLayoutTables(tx, eventId, layout);
}

/**
 * Re-point snapshotted bookings at the rebuilt seats wherever the
 * new map still has the same table label + seat number. A booking
 * the new map has no seat for is released and its guest goes back
 * to INVITED (their link still works — they pick again); those
 * guests are returned as `moved`, in snapshot order, so the UI
 * can name them.
 */
export async function repointBookings(
  tx: DbAdapter,
  eventId: string,
  seatIds: Map<string, string>,
  booked: BookedSeat[],
): Promise<{ guestId: string; guestName: string }[]> {
  const moved: { guestId: string; guestName: string }[] = [];
  const rebook = tx.prepare(
    `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`,
  );
  // S-10: the re-inserted booking carries its event_id, so 010's
  // composite FKs check it instead of skipping the row as NULL
  // (MATCH SIMPLE). Same 000-only tolerance as booking.ts: the
  // column may not exist yet on a pre-010 database.
  const hasEventId = (await getTableColumns(tx, "bookings")).includes("event_id");
  const reinsertBooking = tx.prepare(
    hasEventId
      ? `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`
      : `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`,
  );
  // REC-3C: only a CONFIRMED guest returns to INVITED to pick
  // again. An ARRIVED guest whose seat disappears is already in
  // the building — un-seating must not un-arrive them (the
  // unassignSeat precedent); a DECLINED guest is never resurrected
  // to INVITED by a map edit either.
  const unseat = tx.prepare(
    `UPDATE guests SET status = 'INVITED' WHERE id = ? AND status = 'CONFIRMED'`,
  );
  const unseated = new Set<string>();
  for (const b of booked) {
    const seatId = seatIds.get(`${b.table_label}:${b.seat_label}`);
    if (!seatId) {
      // The new map has no such seat: release the guest. They keep
      // their invitation link and pick again.
      if (!unseated.has(b.guest_id)) {
        await unseat.run(b.guest_id);
        moved.push({ guestId: b.guest_id, guestName: b.guest_name });
        unseated.add(b.guest_id);
      }
      continue;
    }
    await rebook.run(b.guest_id, seatId);
    await reinsertBooking.run(
      newId(),
      b.guest_id,
      seatId,
      b.meal ?? null,
      nowIso(),
      ...(hasEventId ? [eventId] : []),
    );
  }
  return moved;
}

/**
 * Copy-on-write venue-layout write (Step 9 item 7 fix), inside
 * updateVenueLayout's transaction: the venue row may be SHARED —
 * the dedupe reuse leaves two events on one row, and Duplicate
 * carries the source event's venueId — so mutating it in place
 * would reshape the other events' stored hall (their rebuilds
 * read it: duplicate, seating OFF→ON). Count the events on this
 * row INSIDE this transaction: SQLite serialises writers
 * (BEGIN IMMEDIATE) and Postgres runs every statement here on
 * the one tx client, so a concurrent edit cannot slip between
 * the count and the clone + repoint + mutate below.
 * Shared (>1): clone the row, repoint ONLY this event at the
 * clone, mutate the clone. Sole owner (1): mutate in place, as
 * today — no extra row, no behaviour change. Built-in venues
 * never reach here: the isCustom guard refuses them, and
 * cloneCustomVenue itself throws for a non-custom row.
 */
async function copyOnWriteVenueLayout(
  tx: DbAdapter,
  eventId: string,
  venue: Venue,
  layout: TableSpec[],
): Promise<void> {
  const refs = row<{ n: number }>(
    await tx
      .prepare(`SELECT COUNT(*) AS n FROM events WHERE venue_id = ?`)
      .get(venue.id),
  );
  let venueId = venue.id;
  if ((refs?.n ?? 0) > 1) {
    const clone = await cloneCustomVenue(venue.id);
    await tx
      .prepare(`UPDATE events SET venue_id = ? WHERE id = ?`)
      .run(clone.id, eventId);
    venueId = clone.id;
  }
  // getDb() joins this transaction, so the layout update lands on
  // the clone (or the sole-owned row) atomically with the rebuild
  // above — the edit is all-or-nothing with the clone + repoint.
  await updateCustomVenueLayout(venueId, layout);
}

/**
 * Replace an event's twin map (v2.3, §3 — the correction editor).
 * Only for custom-venue events, and only with a layout that passes
 * checkLayout at every rendered width. The old tables + seats are
 * deleted and re-inserted fresh (all FREE) in one transaction, and the
 * venue row keeps the edited map so Duplicate and later events reuse
 * it. Copy-on-write (Step 9 item 7 fix): when the venue row is shared
 * by more than one event, the edit clones the row first and repoints
 * only this event at the clone — the other events keep their stored
 * hall; a sole-owned row is still mutated in place.
 * Throws on an invalid layout (400).
 *
 * v2.5 (A12): the map is no longer hard-locked after the first
 * booking. Editing a locked map needs `confirmLocked: true` — the
 * host has seen the warning — and booked guests KEEP their seats
 * wherever the new map still has the same table label + seat number:
 * their bookings are re-pointed at the new seats in the same
 * transaction. A booking the new map has no seat for is released and
 * its guest goes back to INVITED (their link still works — they pick
 * again); those guests are returned as `moved` so the UI can name
 * them. Delete order matters on Postgres (v2.2.1 lesson): bookings
 * first (they reference seats, no cascade), then seats, then tables.
 */
export async function updateVenueLayout(
  eventId: string,
  layout: TableSpec[],
  opts?: { confirmLocked?: boolean },
): Promise<{
  event: Event;
  moved: { guestId: string; guestName: string }[];
  /** Wave 4 W4-03 undo facts: the layout before this edit and the
   * exact bookings it released (host-only response). */
  previousLayout: TableSpec[];
  released: {
    guestId: string; guestName: string; tableLabel: string;
    seatLabel: string; meal: string | null;
  }[];
}> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const venue = await getVenue(event.venueId);
  if (!venue || !venue.isCustom) {
    throw new Error("Only a custom hall's map can be changed.");
  }
  layout = normalizeLayoutGeometry(layout);
  const locked = await isVenueLayoutLocked(eventId);
  if (locked && !opts?.confirmLocked) {
    throw new Error(
      "Seats are already booked — confirm the change to move the map. Booked guests keep their seats where the new map still has them.",
    );
  }
  const problems = validateCustomLayout(layout);
  if (problems.length > 0) {
    throw new Error(`This hall cannot be drawn — ${problems[0]}`);
  }
  const previousLayout = resolveVenueLayout(venue);
  let moved: { guestId: string; guestName: string }[] = [];
  let released: {
    guestId: string; guestName: string; tableLabel: string;
    seatLabel: string; meal: string | null;
  }[] = [];
  await withTransaction(async (tx) => {
    const booked = await snapshotBookings(tx, eventId);
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(eventId);
    const seatIds = await rebuildHallTables(tx, eventId, layout);
    moved = await repointBookings(tx, eventId, seatIds, booked);
    const movedIds = new Set(moved.map((m) => m.guestId));
    released = booked
      .filter((b) => movedIds.has(b.guest_id))
      .map((b) => ({
        guestId: b.guest_id, guestName: b.guest_name,
        tableLabel: b.table_label, seatLabel: b.seat_label, meal: b.meal,
      }));
    await copyOnWriteVenueLayout(tx, eventId, venue, layout);
  });
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, moved, previousLayout, released };
}

/**
 * Change an event's venue after creation (v2.5, A12). Settings used
 * to offer theme only — the venue was frozen at creation. The new
 * venue's layout replaces the map; booked guests keep their seats
 * wherever the new layout still has the same table label + seat
 * number (same remap as updateVenueLayout), and guests whose seat
 * disappears go back to INVITED. Returns the moved guests so the UI
 * can name them. The venue row itself is untouched.
 */
export async function changeEventVenue(
  eventId: string,
  venueId: string,
  opts?: { confirmLocked?: boolean },
): Promise<{ event: Event; moved: { guestId: string; guestName: string }[] }> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const venue = await getVenue(venueId);
  if (!venue) throw new Error("Venue not found");
  if (venue.id === event.venueId) return { event, moved: [] };
  const layout = resolveVenueLayout(venue);
  const locked = await isVenueLayoutLocked(eventId);
  if (locked && !opts?.confirmLocked) {
    throw new Error(
      "Seats are already booked — confirm the change to move the venue. Booked guests keep their seats where the new hall still has them.",
    );
  }
  let moved: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    const booked = await snapshotBookings(tx, eventId);
    await tx.prepare(
      `DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(eventId);
    const seatIds = await rebuildHallTables(tx, eventId, layout, async (innerTx) => {
      await innerTx.prepare(`UPDATE events SET venue_id = ? WHERE id = ?`).run(
        venueId,
        eventId,
      );
    });
    moved = await repointBookings(tx, eventId, seatIds, booked);
  });
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, moved };
}

/**
 * The seating on/off toggle (Phase 3, M5 — Shady's locked decision
 * 3). The host turns seating off in Settings; behaviour follows the
 * DATA, never a flag: seating exists exactly when the event has a
 * venue AND tables (hasSeating), so the toggle only ever adds or
 * removes the tables/seats rows — there is no column to disagree
 * with the data.
 *
 * - OFF is REFUSED while any booking exists (409
 *   SEATING_HAS_BOOKINGS): a hall with guests seated in it cannot
 *   silently lose its seats. The host removes the seats first.
 *   Allowed with zero bookings: tables + seats are deleted in one
 *   transaction (hold requests cascade off the deleted seats, 010
 *   FK; seating rules and keep-apart stay stored — they reference
 *   guests, not seats, and apply again if seating turns back on).
 *   Confirmed guests keep their status: with no seats, CONFIRMED
 *   with no bookings IS the seatless state.
 * - ON rebuilds tables/seats from the venue's layout through the
 *   SAME insertLayoutTables path changeEventVenue uses. It needs a
 *   hall (409 SEATING_NEEDS_HALL without one). Confirmed guests
 *   with no seats go back to INVITED so they pick a seat from their
 *   link — the same rule changeEventVenue applies to guests whose
 *   seat disappears. ARRIVED guests keep their status: they already
 *   entered, and no seat assignment can un-enter them.
 * - A no-op (already in the requested state) succeeds unchanged.
 */
export async function setEventSeating(
  eventId: string,
  seatingOn: boolean,
  actor: AuditEntry["actor"] = "host",
): Promise<{
  event: Event;
  seating: boolean;
  changed: boolean;
  /** Confirmed guests sent back to INVITED so they pick a seat (ON only). */
  unseated: { guestId: string; guestName: string }[];
}> {
  const event = await getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const current = hasSeating(event, await listTables(eventId));
  if (seatingOn === current) {
    return { event, seating: current, changed: false, unseated: [] };
  }
  if (!seatingOn) return turnSeatingOff(eventId, actor);
  return turnSeatingOn(event, actor);
}

/** Seating OFF: refused while any booking exists; otherwise the
 * tables/seats rows go in one transaction. */
async function turnSeatingOff(
  eventId: string,
  actor: AuditEntry["actor"],
): Promise<{
  event: Event;
  seating: boolean;
  changed: boolean;
  unseated: { guestId: string; guestName: string }[];
}> {
  // Tenant-scoped join, same rule as isVenueLayoutLocked: a
  // corrupt booking on a foreign seat never blocks seating off.
  const booked = row<{ n: number }>(
    await (await getDb())
      .prepare(
        `SELECT COUNT(*) AS n FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
         WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  if ((booked?.n ?? 0) > 0) throw new Error(SEATING_HAS_BOOKINGS_MESSAGE);
  await withTransaction(async (tx) => {
    await tx.prepare(`DELETE FROM seats WHERE event_id = ?`).run(eventId);
    await tx.prepare(`DELETE FROM tables WHERE event_id = ?`).run(eventId);
  });
  await recordAudit(eventId, "settings_changed", actor, "Seating turned off");
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, seating: false, changed: true, unseated: [] };
}

/** Seating ON: rebuild from the venue's layout; confirmed guests
 * with no seats go back to INVITED so they pick from their link. */
async function turnSeatingOn(
  event: Event,
  actor: AuditEntry["actor"],
): Promise<{
  event: Event;
  seating: boolean;
  changed: boolean;
  unseated: { guestId: string; guestName: string }[];
}> {
  const eventId = event.id;
  if (event.venueId === null) throw new Error(SEATING_NEEDS_HALL_MESSAGE);
  const venue = await getVenue(event.venueId);
  if (!venue) throw new Error("Venue not found");
  const layout = resolveVenueLayout(venue);
  const unseated: { guestId: string; guestName: string }[] = [];
  await withTransaction(async (tx) => {
    await rebuildHallTables(tx, eventId, layout);
    const confirmed = rows<{ id: string; name: string }>(
      await tx
        .prepare(
          // Tenant-scoped: only a booking on THIS event's seat
          // counts as seated — a corrupt foreign-seat booking
          // sends the guest back to picking like any unseated
          // confirmed guest. bookings.event_id not named (pre-010).
          `SELECT g.id, g.name FROM guests g
           LEFT JOIN bookings b ON b.guest_id = g.id
             AND b.seat_id IN (SELECT id FROM seats WHERE event_id = ?)
           WHERE g.event_id = ? AND g.status = 'CONFIRMED' AND b.id IS NULL
           GROUP BY g.id, g.name`,
        )
        .all(eventId, eventId),
    );
    for (const g of confirmed) {
      await tx
        .prepare(`UPDATE guests SET status = 'INVITED' WHERE id = ?`)
        .run(g.id);
      unseated.push({ guestId: g.id, guestName: g.name });
    }
  });
  await recordAudit(eventId, "settings_changed", actor, "Seating turned on");
  const updated = await getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return { event: updated, seating: true, changed: true, unseated };
}
