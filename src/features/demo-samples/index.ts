/**
 * Demo samples — the Living Demo's 12 sample guests.
 *
 * Public API of the `demo-samples` feature (feature boundaries:
 * other code imports ONLY this file, never the internals — there
 * are none; the data and the seeder live here together).
 *
 * WHAT THEY ARE (D-LD1, locked): 12 deterministic guests — same
 * names, seats and meals on every reseed, no randomness — on the
 * demo event ONLY (demo-meridian-labs-annual-dinner, 120 seats):
 * 8 CONFIRMED with real booked seats, 4 INVITED awaiting reply,
 * 0 checked in (the night is 92 days away — an arrival now would
 * break the fiction), 0 declined, party size 1 each. Confirmed
 * seats spread unevenly 3–2–2–1 across 4 non-VIP tables (a 3-seat
 * cluster reads like real colleagues; even spacing reads staged).
 * Meals 5 meat / 3 vegetarian among the confirmed; the awaiting
 * have no meal yet. Names are realistic first name + initial — the
 * badge does the labelling, so no name carries "sample", "test" or
 * "demo", and there are no VIPs, no staff-like names, no joke names.
 *
 * HOW THEY ARE SEEDED (D-LD4, D-LD5): `seedDemoSamples` runs inside
 * the caller's transaction (the demo reset's wipe + reseed is one
 * transaction; the fresh-demo seed runs its own). Confirmed samples
 * hold REAL booked seats through the same invariants the real
 * confirm path writes — seat BOOKED + booked_by_guest_id, a bookings
 * row with the meal and the event id, guest CONFIRMED + meal + mode
 * 'assigned' — written here directly because the service-level
 * confirm functions open their own transactions and cannot run
 * inside the reset's (a nested withTransaction is refused). A
 * visitor can still pick any free seat, and a sample's seat refuses
 * a second booking through the same conditional UPDATE + UNIQUE
 * anchors the real path relies on (proved by
 * tests/demo-samples.test.ts).
 *
 * BOUNDARIES (D-LD3): this feature imports ONLY shared code
 * (src/lib/*). It never imports another feature, and shared code
 * never imports it — the demo reset route (app level) and the
 * db:seed-demo script pass `seedDemoSamples` in as a callback, so
 * the wipe + reseed stays atomic without shared code reaching up
 * into a feature. The seeder refuses any event id that is not the
 * demo, and refuses to run twice on the same event (a double seed
 * is a caller bug — fail loudly, never silently duplicate).
 */
import { nowIso, row, type DbAdapter } from "@/lib/db";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { newEntryCode, newId, newToken } from "@/lib/tokens";

export type SampleGuestStatus = "CONFIRMED" | "INVITED";

/** One sample guest, exactly as reseeded every day. `table` /
 * `seat` are the twin's own labels ("T-03" / "1"); `meal` is the
 * demo's meal-option string. Awaiting guests carry null for both. */
export interface SampleGuestDef {
  name: string;
  table: string;
  seat: string | null;
  meal: "Meat dish" | "Vegetarian dish" | null;
  status: SampleGuestStatus;
  partySize: 1;
}

/**
 * The 12, in seat order. Tables T-03 (3), T-05 (2), T-06 (2),
 * T-08 (1) — spread across the hall, none of them a VIP table
 * (T-01/T-02). Names mix EN- and AR-leaning first names with no
 * visible pattern: no alphabetical seating, no origin clustering.
 */
export const SAMPLE_GUESTS: readonly SampleGuestDef[] = [
  { name: "Layla H.", table: "T-03", seat: "1", meal: "Meat dish", status: "CONFIRMED", partySize: 1 },
  { name: "Omar K.", table: "T-03", seat: "2", meal: "Vegetarian dish", status: "CONFIRMED", partySize: 1 },
  { name: "Sara M.", table: "T-03", seat: "3", meal: "Meat dish", status: "CONFIRMED", partySize: 1 },
  { name: "Karim A.", table: "T-05", seat: "1", meal: "Meat dish", status: "CONFIRMED", partySize: 1 },
  { name: "Maya R.", table: "T-05", seat: "2", meal: "Vegetarian dish", status: "CONFIRMED", partySize: 1 },
  { name: "Youssef N.", table: "T-06", seat: "1", meal: "Meat dish", status: "CONFIRMED", partySize: 1 },
  { name: "Hana S.", table: "T-06", seat: "2", meal: "Meat dish", status: "CONFIRMED", partySize: 1 },
  { name: "Adam F.", table: "T-08", seat: "1", meal: "Vegetarian dish", status: "CONFIRMED", partySize: 1 },
  { name: "Nour B.", table: "T-03", seat: null, meal: null, status: "INVITED", partySize: 1 },
  { name: "Tarek D.", table: "T-05", seat: null, meal: null, status: "INVITED", partySize: 1 },
  { name: "Lina E.", table: "T-06", seat: null, meal: null, status: "INVITED", partySize: 1 },
  { name: "Mostafa G.", table: "T-08", seat: null, meal: null, status: "INVITED", partySize: 1 },
];

export const SAMPLE_GUEST_COUNT = SAMPLE_GUESTS.length;

/**
 * Seed the 12 sample guests onto `eventId`, inside the caller's
 * transaction `tx` — the caller owns the transaction, this function
 * only writes in it. Throws unless the event is the demo, unless
 * the demo event exists, when samples are already present, or when
 * a named seat is missing or not free: a half-seeded demo is a lie,
 * so any of those rolls the whole transaction back.
 */
export async function seedDemoSamples(
  tx: DbAdapter,
  eventId: string,
): Promise<void> {
  if (eventId !== DEMO_EVENT_ID) {
    throw new Error(
      "seedDemoSamples: sample guests exist only for the demo event",
    );
  }
  const event = row<{ id: string }>(
    await tx.prepare(`SELECT id FROM events WHERE id = ?`).get(eventId),
  );
  if (!event) {
    throw new Error("seedDemoSamples: the demo event does not exist");
  }
  const already = row<{ n: number }>(
    await tx
      .prepare(
        `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND is_sample = 1`,
      )
      .get(eventId),
  );
  if ((already?.n ?? 0) > 0) {
    throw new Error("seedDemoSamples: the demo already has sample guests");
  }
  const createdAt = nowIso();
  for (const def of SAMPLE_GUESTS) {
    const id = newId();
    const token = newToken();
    // Entry codes must be unique; regenerate on the (astronomically
    // unlikely) collision instead of failing the whole seed — the
    // same loop saveGuests uses.
    let entryCode = newEntryCode("Meridian Labs Annual Dinner");
    for (let tries = 0; tries < 5; tries++) {
      const clash = await tx
        .prepare(`SELECT 1 FROM guests WHERE entry_code = ?`)
        .get(entryCode);
      if (!clash) break;
      entryCode = newEntryCode("Meridian Labs Annual Dinner");
    }
    await tx
      .prepare(
        `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, phone, group_name, created_at, is_sample)
         VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, NULL, NULL, ?, 1)`,
      )
      .run(id, eventId, def.name, token, entryCode, createdAt);
    if (def.status !== "CONFIRMED") continue;
    // The confirmed seat, by the twin's own labels — never by row
    // order, so a layout change that renumbers seats cannot move a
    // sample onto the wrong chair silently.
    const seat = row<{ id: string }>(
      await tx
        .prepare(
          `SELECT s.id FROM seats s JOIN tables t ON t.id = s.table_id
           WHERE s.event_id = ? AND t.label = ? AND s.label = ?`,
        )
        .get(eventId, def.table, def.seat),
    );
    if (!seat) {
      throw new Error(
        `seedDemoSamples: no seat ${def.table}/${def.seat} on the demo event`,
      );
    }
    // Conditional UPDATE: the seat must still be FREE in the same
    // statement that books it — the same anchor the real assign
    // path uses, so a racing booking can never share the chair.
    const changed = (
      await tx
        .prepare(
          `UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ?, held_by_guest_id = NULL, hold_expires_at = NULL
           WHERE id = ? AND event_id = ? AND status = 'FREE'`,
        )
        .run(id, seat.id, eventId)
    ).changes;
    if (changed === 0) {
      throw new Error(
        `seedDemoSamples: seat ${def.table}/${def.seat} is not free`,
      );
    }
    await tx
      .prepare(
        `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(newId(), id, seat.id, def.meal, createdAt, eventId);
    await tx
      .prepare(
        `UPDATE guests SET status = 'CONFIRMED', meal = ?, mode = 'assigned' WHERE id = ?`,
      )
      .run(def.meal, id);
  }
}
