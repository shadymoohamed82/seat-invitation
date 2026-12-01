/**
 * Events and the hall layout.
 *
 * The hall is a plan: tables have (x, y) positions in a 100 × 130 plan
 * (stage at the top, entrance at the bottom), so the on-screen twin map is
 * drawn from the same data the booking engine uses. The demo layout matches
 * the approved hall-twin image: 8 round tables (T-01…T-08, 10 seats each)
 * around a central wooden dance floor, 2 long tables (T-09, T-10, 20 seats
 * each) on the sides, VIP tables T-01/T-02 nearest the stage.
 */
import { getDb, row, rows, withTransaction, nowIso } from "./db";
import { newId } from "./tokens";
import { getVenue } from "./venues";
import type { Event, HallTable, LinkMode, Seat, SeatView, TableWithSeats } from "./types";

export interface CreateEventInput {
  name: string;
  date: string; // ISO
  venueId: string;
  linkMode?: LinkMode;
  mealOptions?: string[];
}

interface TableSpec {
  label: string;
  kind: "round" | "long";
  x: number;
  y: number;
  vip: boolean;
  seats: number;
}

const DEMO_LAYOUT: TableSpec[] = [
  { label: "T-01", kind: "round", x: 30, y: 18, vip: true, seats: 10 },
  { label: "T-02", kind: "round", x: 70, y: 18, vip: true, seats: 10 },
  { label: "T-03", kind: "round", x: 18, y: 38, vip: false, seats: 10 },
  { label: "T-04", kind: "round", x: 18, y: 58, vip: false, seats: 10 },
  { label: "T-05", kind: "round", x: 18, y: 78, vip: false, seats: 10 },
  { label: "T-06", kind: "round", x: 82, y: 38, vip: false, seats: 10 },
  { label: "T-07", kind: "round", x: 82, y: 58, vip: false, seats: 10 },
  { label: "T-08", kind: "round", x: 82, y: 78, vip: false, seats: 10 },
  { label: "T-09", kind: "long", x: 5, y: 58, vip: false, seats: 20 },
  { label: "T-10", kind: "long", x: 95, y: 58, vip: false, seats: 20 },
];

export function createEvent(input: CreateEventInput): Event {
  const venue = getVenue(input.venueId);
  if (!venue) throw new Error("Venue not found");
  const eventId = newId();
  const mealOptions =
    input.mealOptions && input.mealOptions.length > 0
      ? input.mealOptions
      : ["Meat", "Vegetarian"];

  withTransaction((tx) => {
    tx.prepare(
      `INSERT INTO events (id, name, date, venue_id, link_mode, general_open, meal_options, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      eventId,
      input.name,
      input.date,
      input.venueId,
      input.linkMode ?? "private",
      JSON.stringify(mealOptions),
      nowIso(),
    );
    const insertTable = tx.prepare(
      `INSERT INTO tables (id, event_id, label, kind, x, y, vip) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertSeat = tx.prepare(
      `INSERT INTO seats (id, table_id, event_id, label, status) VALUES (?, ?, ?, ?, 'FREE')`,
    );
    for (const spec of DEMO_LAYOUT) {
      const tableId = newId();
      insertTable.run(
        tableId,
        eventId,
        spec.label,
        spec.kind,
        spec.x,
        spec.y,
        spec.vip ? 1 : 0,
      );
      for (let i = 1; i <= spec.seats; i++) {
        insertSeat.run(newId(), tableId, eventId, String(i));
      }
    }
  });

  const created = getEvent(eventId);
  if (!created) throw new Error("Event creation failed");
  return created;
}

export function getEvent(id: string): Event | undefined {
  const db = getDb();
  const r = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM events WHERE id = ?`).get(id),
  );
  if (!r) return undefined;
  return mapEvent(r);
}

export function listEvents(): (Event & { guestCount: number })[] {
  const db = getDb();
  const found = rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT e.*, (SELECT COUNT(*) FROM guests g WHERE g.event_id = e.id) AS guest_count
         FROM events e ORDER BY e.created_at DESC`,
      )
      .all(),
  );
  return found.map((r) => ({
    ...mapEvent(r),
    guestCount: r.guest_count as number,
  }));
}

export function listTables(eventId: string): HallTable[] {
  const db = getDb();
  return rows<Record<string, unknown>>(
    db
      .prepare(`SELECT * FROM tables WHERE event_id = ? ORDER BY label`)
      .all(eventId),
  ).map((r) => ({
    id: r.id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    kind: r.kind as "round" | "long",
    x: r.x as number,
    y: r.y as number,
    vip: (r.vip as number) === 1,
  }));
}

/** Tables with their seats attached — what the twin map renders. */
export function listTablesWithSeats(eventId: string): TableWithSeats[] {  const tables = listTables(eventId);
  const seats = listSeats(eventId);
  const byTable = new Map<string, SeatView[]>();
  for (const seat of seats) {
    const list = byTable.get(seat.tableId) ?? [];
    list.push(seat);
    byTable.set(seat.tableId, list);
  }
  return tables.map((t) => ({ ...t, seats: byTable.get(t.id) ?? [] }));
}

/**
 * The demo hall layout as tables with all seats FREE — used by the venue
 * picker so the host sees the LAYOUT he is choosing (tables, stage,
 * dance floor, entrance), drawn from the same data the booking engine
 * uses. No photo is involved: the layout is the venue.
 */
export function demoLayoutTables(): TableWithSeats[] {
  return DEMO_LAYOUT.map((spec, ti) => ({
    id: `demo-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `demo-${spec.label}-${i + 1}`,
      tableId: `demo-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/**
 * Cheap change fingerprint for an event, for lightweight live polling.
 *
 * BEST PRACTICE (performance budget): the dashboard and the guest map
 * used to re-download the whole hall (~50 KB: 120 seats + guests) every
 * 3 seconds. Instead, clients poll this tiny fingerprint and only
 * re-fetch the full payload when it changes. The fingerprint is an
 * aggregate of indexed COUNTs — it moves whenever anything the screens
 * show changes (guest funnel, approvals, seat states, meal counts,
 * check-ins) and it costs a few indexed queries, no extra writes and no
 * version column that can drift out of sync.
 */
export function eventVersion(eventId: string): string {
  const db = getDb();
  const guestCounts = rows<{ status: string; n: number }>(
    db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM guests WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const approved = row<{ n: number }>(
    db
      .prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND approved = 1`)
      .get(eventId),
  );
  const seatCounts = rows<{ status: string; n: number }>(
    db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM seats WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const meals = rows<{ meal: string | null; n: number }>(
    db
      .prepare(
        `SELECT meal, COUNT(*) AS n FROM guests
         WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') AND meal IS NOT NULL
         GROUP BY meal`,
      )
      .all(eventId),
  );
  const checkins = row<{ n: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`,
      )
      .get(eventId),
  );
  const fingerprint = JSON.stringify({
    g: guestCounts,
    a: approved?.n ?? 0,
    s: seatCounts,
    m: meals,
    c: checkins?.n ?? 0,
  });
  // Small FNV-1a hash — the version only needs to change when data does.
  let h = 0x811c9dc5;
  for (let i = 0; i < fingerprint.length; i++) {
    h ^= fingerprint.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function listSeats(eventId: string): SeatView[] {
  const db = getDb();
  return rows<Record<string, unknown>>(
    db
      .prepare(
        `SELECT s.*, t.label AS table_label, t.kind AS table_kind,
                t.vip AS table_vip, t.x AS table_x, t.y AS table_y
         FROM seats s JOIN tables t ON t.id = s.table_id
         WHERE s.event_id = ? ORDER BY t.label, CAST(s.label AS INTEGER)`,
      )
      .all(eventId),
  ).map(mapSeatView);
}

export interface EventStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
}

/** Dashboard numbers: funnel counts, meal counts, attendance %. */
export function eventStats(eventId: string): EventStats {
  const db = getDb();
  const counts = rows<{ status: string; n: number }>(
    db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM guests WHERE event_id = ? GROUP BY status`,
      )
      .all(eventId),
  );
  const byStatus = new Map(counts.map((c) => [c.status, c.n]));
  const invited = [...byStatus.values()].reduce((a, b) => a + b, 0);
  const confirmed = byStatus.get("CONFIRMED") ?? 0;
  const arrived = byStatus.get("ARRIVED") ?? 0;
  const declined = byStatus.get("DECLINED") ?? 0;
  const pending = byStatus.get("INVITED") ?? 0;
  const mealRows = rows<{ meal: string | null; n: number }>(
    db
      .prepare(
        `SELECT meal, COUNT(*) AS n FROM guests
         WHERE event_id = ? AND status IN ('CONFIRMED', 'ARRIVED') AND meal IS NOT NULL
         GROUP BY meal`,
      )
      .all(eventId),
  );
  const meals: Record<string, number> = {};
  for (const m of mealRows) {
    if (m.meal) meals[m.meal] = m.n;
  }
  const attendancePct =
    invited === 0 ? 0 : Math.round(((confirmed + arrived) / invited) * 100);
  return { invited, confirmed, declined, pending, arrived, meals, attendancePct };
}

export function getSeat(seatId: string): Seat | undefined {
  const db = getDb();
  const r = row<Record<string, unknown>>(
    db.prepare(`SELECT * FROM seats WHERE id = ?`).get(seatId),
  );
  if (!r) return undefined;
  return {
    id: r.id as string,
    tableId: r.table_id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    status: r.status as Seat["status"],
    heldByGuestId: (r.held_by_guest_id as string | null) ?? null,
    holdExpiresAt: (r.hold_expires_at as string | null) ?? null,
    bookedByGuestId: (r.booked_by_guest_id as string | null) ?? null,
  };
}

export function updateEventSettings(
  eventId: string,
  patch: {
    linkMode?: LinkMode;
    generalOpen?: boolean;
    seatCap?: number | null;
    mealOptions?: string[];
  },
): Event {
  const db = getDb();
  const current = getEvent(eventId);
  if (!current) throw new Error("Event not found");
  const linkMode = patch.linkMode ?? current.linkMode;
  const generalOpen =
    patch.generalOpen !== undefined ? (patch.generalOpen ? 1 : 0) : current.generalOpen ? 1 : 0;
  const seatCap = patch.seatCap !== undefined ? patch.seatCap : current.seatCap;
  const mealOptions = patch.mealOptions ?? current.mealOptions;
  db.prepare(
    `UPDATE events SET link_mode = ?, general_open = ?, seat_cap = ?, meal_options = ? WHERE id = ?`,
  ).run(linkMode, generalOpen, seatCap, JSON.stringify(mealOptions), eventId);
  const updated = getEvent(eventId);
  if (!updated) throw new Error("Event update failed");
  return updated;
}

export function mapEvent(r: Record<string, unknown>): Event {
  return {
    id: r.id as string,
    name: r.name as string,
    date: r.date as string,
    venueId: r.venue_id as string,
    linkMode: r.link_mode as LinkMode,
    generalOpen: (r.general_open as number) === 1,
    seatCap: (r.seat_cap as number | null) ?? null,
    mealOptions: JSON.parse((r.meal_options as string) || '["Meat","Vegetarian"]'),
    customQuestions: JSON.parse((r.custom_questions as string) || "[]"),
    status: r.status as string,
    createdAt: r.created_at as string,
  };
}

export function mapSeatView(r: Record<string, unknown>): SeatView {
  return {
    id: r.id as string,
    tableId: r.table_id as string,
    eventId: r.event_id as string,
    label: r.label as string,
    status: r.status as Seat["status"],
    heldByGuestId: (r.held_by_guest_id as string | null) ?? null,
    holdExpiresAt: (r.hold_expires_at as string | null) ?? null,
    bookedByGuestId: (r.booked_by_guest_id as string | null) ?? null,
    tableLabel: r.table_label as string,
    tableKind: r.table_kind as "round" | "long",
    tableVip: (r.table_vip as number) === 1,
    tableX: r.table_x as number,
    tableY: r.table_y as number,
  };
}
