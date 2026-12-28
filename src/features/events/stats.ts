/**
 * Event statistics (feature boundaries row 5, slice 5C; plan E5,
 * Group F) — extracted from the events hub (events.ts) inside the
 * feature, behind the public index. eventStats splits into
 * countPeopleByStatus / countSeatsByStatus / countMeals /
 * findShortfalls / countSampleGuests (+ the pending-approval and
 * has-seats reads), called in the original query order.
 *
 * Dedupe D1: ONE countMeals(eventId, hasSeats) serves both
 * eventStats and mealBookingCounts. The hasSeats branch is
 * preserved EXACTLY (risk R-8): seated events count meals per
 * SEAT from bookings; seatless events count per GUEST by status,
 * times party size. The two SQL strings are the pair the two
 * callers each carried (seated branch since tenant-bound on both
 * join sides, lane E) — pins event-stats-seated-pinned +
 * event-stats-seatless + event-stats + door-approval-gate-c10.
 *
 * Server-only: imports the database — client components must
 * never import the feature index that re-exports this (1d lesson).
 */
import { getDb, row, rows } from "@/lib/db";

export interface EventStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
  /** General-link requests still waiting for the host's approval —
   * NOT counted in `invited` (v2.5, B). */
  pendingApproval: number;
  /** Confirmed guests holding fewer seats than their party (v2.5,
   * A2): the host sees the shortfall per guest, in people. */
  shortfalls: {
    guestId: string;
    guestName: string;
    partySize: number;
    bookedSeats: number;
    missing: number;
  }[];
  /**
   * Living Demo (migration 020): how many of this event's guests
   * are the demo's labelled samples. 12 on the demo, 0 everywhere
   * else. The dashboard's counts note reads this — never a
   * hardcoded 12 — so the note stays honest if the seed ever
   * changes size. Per-event demo counts INCLUDE samples by design
   * (that is the point); cross-event totals never see them, because
   * the organizer home drops the demo entirely.
   */
  sampleGuests: number;
}

/**
 * Dashboard numbers: funnel counts, meal counts, attendance %.
 *
 * v2.5 (A2/A3/B): the dashboard counts PEOPLE, not groups.
 * - invited/pending/declined are sums of party sizes — a party of 4
 *   is 4 invited people, not 1.
 * - attendancePct is arrived / (invited - declined) (v2.5.1, 5d):
 *   decliners are out of the denominator — they can never attend.
 * - confirmed/arrived are BOOKED SEATS: a confirmed party of 4 is 4
 *   confirmed people. (A confirmed guest with no seats cannot exist
 *   any more — confirm requires the full party or a declared
 *   shortfall — but the count stays seat-based so it can never lie.)
 * - meals are counted PER SEAT from the bookings table: a 4-seat
 *   booking that chose "Meat dish" is "Meat dish" × 4, not × 1.
 * - invited counts only APPROVED guests: a general-link request
 *   waiting for approval is `pendingApproval`, not an invitation.
 */
export async function eventStats(eventId: string): Promise<EventStats> {
  const people = await countPeopleByStatus(eventId);
  const hasSeats = await eventHasSeats(eventId);
  const seatsByStatus = await countSeatsByStatus(eventId);
  // Seatless: confirmed/arrived count PEOPLE by status (SUM of
  // party_size, already in `people`) — a confirmed guest with no
  // seats cannot exist on a seated event, but IS the normal case
  // here. Seated: booked seats, exactly as before.
  const confirmed = hasSeats
    ? (seatsByStatus.get("CONFIRMED") ?? 0) + (seatsByStatus.get("ARRIVED") ?? 0)
    : (people.get("CONFIRMED") ?? 0) + (people.get("ARRIVED") ?? 0);
  const arrived = hasSeats
    ? (seatsByStatus.get("ARRIVED") ?? 0)
    : (people.get("ARRIVED") ?? 0);
  const invited =
    (people.get("INVITED") ?? 0) +
    (people.get("CONFIRMED") ?? 0) +
    (people.get("ARRIVED") ?? 0) +
    (people.get("DECLINED") ?? 0);
  const declined = people.get("DECLINED") ?? 0;
  const pending = people.get("INVITED") ?? 0;
  const pendingApproval = await countPendingApprovalPeople(eventId);
  const meals = await countMeals(eventId, hasSeats);
  const shortfalls = await findShortfalls(eventId, hasSeats);
  // v2.4 (item 6): attendance is ARRIVED / invited — actual attendance.
  // v2.5.1 (5d): the denominator excludes DECLINED guests — a guest
  // who said they are not coming can never attend, so counting them
  // caps the percentage below 100% for a full house. Formula:
  // attendancePct = arrived / (invited - declined), 0 when nobody
  // was invited or everyone declined.
  const attendingBase = invited - declined;
  const attendancePct =
    attendingBase === 0 ? 0 : Math.round((arrived / attendingBase) * 100);
  const sampleGuests = await countSampleGuests(eventId);
  return {
    invited,
    confirmed,
    declined,
    pending,
    arrived,
    meals,
    attendancePct,
    pendingApproval,
    shortfalls,
    sampleGuests,
  };
}

/** Bookings per meal option, by seat (v2.5, A9): deleting a meal
 * option the guests already chose must warn first — this is the count
 * the warning shows. */
export async function mealBookingCounts(eventId: string): Promise<Record<string, number>> {
  // Phase 3 (M5): a seatless event has no bookings, so the per-seat
  // count would read 0 for every meal and the delete warning would
  // never fire. With no seats, count per GUEST by status — one
  // choice per party, times the party size — the same rule
  // eventStats uses for seatless meals (countMeals, D1).
  const hasSeats = await eventHasSeats(eventId);
  return countMeals(eventId, hasSeats);
}

/** Approved people (SUM of party sizes) per guest status. */
async function countPeopleByStatus(eventId: string): Promise<Map<string, number>> {
  const db = await getDb();
  const byStatus = rows<{ status: string; people: number }>(
    await db
      .prepare(
        `SELECT status, SUM(party_size) AS people FROM guests
         WHERE event_id = ? AND approved = 1 GROUP BY status`,
      )
      .all(eventId),
  );
  return new Map(byStatus.map((c) => [c.status, c.people]));
}

/**
 * Phase 3 (M5): whether this event has seats at all — seating
 * exists exactly when tables exist (a hall event always fans its
 * layout out into tables at creation; a no-hall event, and a hall
 * event with seating turned off, have zero). The seat-based
 * counting applies ONLY when seats exist; a seatless event counts
 * by guest STATUS instead (R2). Seated counting is untouched —
 * see tests/event-stats-seated-pinned.test.ts.
 */
async function eventHasSeats(eventId: string): Promise<boolean> {
  const db = await getDb();
  const tableCountRow = row<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM tables WHERE event_id = ?`)
      .get(eventId),
  );
  return (tableCountRow?.n ?? 0) > 0;
}

/** Booked seats per guest status (CONFIRMED/ARRIVED only). */
async function countSeatsByStatus(eventId: string): Promise<Map<string, number>> {
  const db = await getDb();
  // C#10: seat-based counts are approved-only, like the
  // people counts above. An unapproved guest cannot hold a seat
  // (hold gate), but a host-assigned VIP booking could still put
  // them on a seat — without this filter the dashboard would count
  // a guest the door refuses as confirmed/arrived.
  const confirmedSeats = rows<{ status: string; seats: number }>(
    await db
      .prepare(
        // Tenant-scoped join: bound on BOTH sides, so a corrupt
        // or pre-composite-FK booking on a foreign seat never
        // counts as a confirmed/arrived seat in this event.
        // bookings.event_id is not named (absent pre-010).
        `SELECT g.status, COUNT(*) AS seats FROM bookings b
         JOIN guests g ON g.id = b.guest_id
         JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
         WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1
         GROUP BY g.status`,
      )
      .all(eventId),
  );
  return new Map(confirmedSeats.map((c) => [c.status, c.seats]));
}

/** People still waiting for the host's approval (general link). */
async function countPendingApprovalPeople(eventId: string): Promise<number> {
  const db = await getDb();
  // Fix round (verifier low-severity note): the count uses the SAME
  // filter as the still-outside pending list (checkin.ts) — status IN
  // ('INVITED','CONFIRMED') AND approved = 0. The old query counted
  // every approved = 0 guest, so a guest who DECLINED before the host
  // approved them was counted in the dashboard's pendingApproval
  // number (NeedsYou) while appearing in no pending list. A declined
  // guest is not waiting for approval any more — they are counted in
  // `declined`, nowhere else.
  const pendingApprovalRow = row<{ people: number }>(
    await db
      .prepare(
        `SELECT SUM(party_size) AS people FROM guests WHERE event_id = ? AND approved = 0 AND status IN ('INVITED', 'CONFIRMED')`,
      )
      .get(eventId),
  );
  return pendingApprovalRow?.people ?? 0;
}

/**
 * Meals per meal option (D1 — the one count behind eventStats and
 * mealBookingCounts). Meals per SEAT (A3): one bookings row is one
 * seat — seated events only. A seatless event has no bookings, so
 * its meals count per GUEST by status: one choice per party, times
 * the party size (the guest picks one meal for the whole party, the
 * same choice the seated path spreads across that party's seats).
 * The hasSeats branch is preserved exactly (R-8) — a wrong merge
 * counts seatless confirmed guests by seats (0) or seated guests
 * by party size.
 *
 * The meal is qualified (b.meal / g.meal): BOTH bookings and guests
 * carry a `meal` column, and a bare `meal` is ambiguous on Postgres
 * — the live A9 guard 400'd with "column reference \"meal\" is
 * ambiguous" while SQLite resolved it silently (v2.5 live
 * verification caught it).
 */
async function countMeals(
  eventId: string,
  hasSeats: boolean,
): Promise<Record<string, number>> {
  const db = await getDb();
  const mealRows = rows<{ meal: string | null; n: number }>(
    await db
      .prepare(
        hasSeats
          ? // Tenant-scoped join: bound on BOTH sides, so a
            // corrupt or pre-composite-FK booking on a foreign
            // seat never counts its meal in this event's catering
            // numbers. bookings.event_id is not named (pre-010).
            `SELECT b.meal, COUNT(*) AS n FROM bookings b
             JOIN guests g ON g.id = b.guest_id
             JOIN seats s ON s.id = b.seat_id AND s.event_id = g.event_id
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND b.meal IS NOT NULL
             GROUP BY b.meal`
          : `SELECT g.meal, SUM(g.party_size) AS n FROM guests g
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1 AND g.meal IS NOT NULL
             GROUP BY g.meal`,
      )
      .all(eventId),
  );
  const meals: Record<string, number> = {};
  for (const m of mealRows) {
    if (m.meal) meals[m.meal] = m.n;
  }
  return meals;
}

/** Confirmed guests holding fewer seats than their party (A2). */
async function findShortfalls(
  eventId: string,
  hasSeats: boolean,
): Promise<EventStats["shortfalls"]> {
  const db = await getDb();
  // Shortfalls (A2): confirmed guests whose booked seats are fewer
  // than their party — only possible after a declared shortfall
  // (partyComing) or a venue change that moved seats. The shortfall
  // is filtered in code, not in SQL: a correlated subquery in the
  // WHERE clause is valid Postgres but pg-mem cannot resolve the
  // outer alias there (v2.5 — the test path died on "column g.id
  // does not exist"). A LEFT JOIN + GROUP BY works on both.
  const shortfallRows = hasSeats
    ? rows<{
        id: string;
        name: string;
        party_size: number;
        booked: number;
      }>(
        await db
          .prepare(
            // Tenant-scoped: only bookings on THIS event's seats
            // count as booked — a corrupt foreign-seat booking
            // leaves the guest a visible shortfall, not silently
            // seated. bookings.event_id is not named (pre-010).
            `SELECT g.id, g.name, g.party_size, COUNT(b.id) AS booked
             FROM guests g
             LEFT JOIN bookings b ON b.guest_id = g.id
               AND b.seat_id IN (SELECT id FROM seats WHERE event_id = ?)
             WHERE g.event_id = ? AND g.status IN ('CONFIRMED', 'ARRIVED') AND g.approved = 1
             GROUP BY g.id, g.name, g.party_size`,
          )
          .all(eventId, eventId),
      )
    : [];
  // Phase 3 (M5): shortfalls are a seating concept — with no seats
  // every confirmed guest would "shortfall" by their whole party.
  // The block hides when there are no seats, so the list is empty
  // here by construction, never by filtering.
  return shortfallRows
    .filter((r) => r.party_size > Number(r.booked))
    .map((r) => ({
      guestId: r.id,
      guestName: r.name,
      partySize: r.party_size,
      bookedSeats: Number(r.booked),
      missing: r.party_size - Number(r.booked),
    }));
}

/** Living-demo sample guests on this event (0 everywhere else). */
async function countSampleGuests(eventId: string): Promise<number> {
  const db = await getDb();
  // Living Demo (migration 020): the sample count, read live — the
  // dashboard note renders it, never a hardcoded number. A database
  // migrated with only 019 or earlier has no is_sample column, so
  // the query throws and the honest read is 0 (the same try/catch
  // shape listGuests uses for the pre-013 method column).
  try {
    const sampleRow = row<{ n: number }>(
      await db
        .prepare(
          `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND is_sample = 1`,
        )
        .get(eventId),
    );
    return sampleRow?.n ?? 0;
  } catch (err) {
    // Only the pre-020 missing column reads 0. Any other DB failure
    // must surface — masking it as "no sample guests" is a silent
    // failure (REC-6 union, Lane D finding).
    if (isMissingSampleColumnError(err)) return 0;
    throw err;
  }
}

/** True only for the pre-020 schema (no guests.is_sample column):
 * SQLite "no such column: is_sample", Postgres 42703 /
 * column "is_sample" does not exist. Exported for its unit pin. */
export function isMissingSampleColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if ((err as { code?: unknown }).code === "42703") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /no such column:\s*is_sample/i.test(msg)
    || /column "?is_sample"? does not exist/i.test(msg);
}
