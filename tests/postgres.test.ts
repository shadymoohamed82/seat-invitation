/**
 * Postgres path tests — the pg adapter (src/lib/db.ts) driven by pg-mem
 * through the SAME sync bridge production uses (worker_threads +
 * Atomics.wait), with pg-mem's pg-compatible Pool inside the worker.
 * The real service layer runs untouched on top: hold → confirm + meal,
 * decline, check-in second scan, INSERT OR IGNORE venues, COUNT(*) as
 * numbers, the conditional-UPDATE path, rollback, and the demo seed +
 * reset. The SQLite suite (147 tests) stays the regression net for the
 * local path; this file proves the Postgres DIALECT path works.
 *
 * What pg-mem CANNOT prove (documented, not hidden):
 * - True multi-connection concurrency: pg-mem is a single in-memory
 *   database, so two "concurrent" holds run sequentially here. The
 *   24-process test (`npm run test:concurrency`, SQLite path) proves
 *   the exactly-1-winner guarantee end to end, and the anchors are
 *   the same SQL on Postgres: the conditional UPDATE (one statement,
 *   atomic by itself) + UNIQUE(bookings.seat_id). What IS asserted
 *   here is the conditional-UPDATE path itself — the loser's UPDATE
 *   matches zero rows and fails.
 * - Real transaction isolation: pg-mem ignores BEGIN/COMMIT/ROLLBACK.
 *   The bridge worker emulates rollback with db.backup()/restore(),
 *   so rollback behaviour IS exercised here — but against the
 *   emulation, not a real server. Live verification on Neon after
 *   deploy is still required (see DEPLOY.md).
 * - `alias.*` in two queries: pg-mem 3.0.14 cannot parse `SELECT e.*`
 *   with a correlated subquery (listEvents) or `SELECT t.*, ... GROUP
 *   BY t.id` (suggestSeating) — both are valid, standard Postgres.
 *   Those two service functions are therefore NOT exercised on the pg
 *   path here; their dialect constructs are proven with explicit
 *   columns instead, and the functions themselves need the live
 *   Neon check after deploy.
 */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  __setDbForTests,
  closeDb,
  createPgAdapter,
  getDb,
  row,
  rows,
  translateSqliteToPg,
  withTransaction,
} from "@/lib/db";
import { createSyncPgClient, DEFAULT_PING_TIMEOUT_MS, resolvePgModulePath } from "@/lib/pg-bridge";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent } from "@/lib/demo";
import {
  createEvent,
  deleteEvent,
  eventStats,
  getEvent,
  listSeats,
  mealBookingCounts,
} from "@/lib/events";
import { getGuestById, listGuests, saveGuests } from "@/lib/guests";
import {
  assignSeatToGuest,
  BookingError,
  confirmBooking,
  declineInvitation,
  holdSeat,
} from "@/lib/booking";
import { checkIn } from "@/lib/checkin";
import { listVenues } from "@/lib/venues";
import { newId, newOperationId } from "@/lib/tokens";
import type { Event } from "@/lib/types";

const require = createRequire(import.meta.url);

beforeAll(() => {
  // The pg adapter, backed by pg-mem, injected as the singleton the
  // service layer reads. No DATABASE_URL, no server, no network.
  const bridge = createSyncPgClient({
    mode: "pgmem",
    pgMemModulePath: require.resolve("pg-mem"),
  });
  __setDbForTests(createPgAdapter(bridge));
});

afterAll(() => {
  closeDb();
});

function makePgEvent(name: string): Event {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}

describe("SQL dialect translation", () => {
  it("rewrites ? placeholders to $1, $2, … in order", () => {
    expect(
      translateSqliteToPg(
        "UPDATE seats SET status = ? WHERE id = ? AND event_id = ?",
      ),
    ).toBe("UPDATE seats SET status = $1 WHERE id = $2 AND event_id = $3");
  });

  it("leaves a ? inside a string literal untouched", () => {
    expect(
      translateSqliteToPg(
        "SELECT * FROM guests WHERE note = 'what?' AND id = ?",
      ),
    ).toBe("SELECT * FROM guests WHERE note = 'what?' AND id = $1");
  });

  it("rewrites INSERT OR IGNORE to ON CONFLICT DO NOTHING", () => {
    expect(
      translateSqliteToPg(
        "INSERT OR IGNORE INTO venues (id, name) VALUES (?, ?)",
      ),
    ).toBe(
      "INSERT INTO venues (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    );
  });
});

describe("demo seed + reset on the Postgres path", () => {
  it("reset returns false when there is no demo event yet", () => {
    expect(resetDemoEvent()).toBe(false);
  });

  it("seeds the demo event with the fixed id, 120 seats, 0 guests", () => {
    const seeded = ensureDemoSeeded();
    expect(seeded).not.toBeNull();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(seeded!.event.name).toBe("Meridian Labs Annual Dinner");
    expect(listSeats(DEMO_EVENT_ID)).toHaveLength(120);
    expect(listGuests(DEMO_EVENT_ID)).toHaveLength(0);
    expect(getEvent(DEMO_EVENT_ID)?.id).toBe(DEMO_EVENT_ID);
  });

  it("seeding twice is a no-op", () => {
    expect(ensureDemoSeeded()).toBeNull();
    // listEvents() is not used here: its correlated subquery
    // (`SELECT e.*, (SELECT COUNT(*) ...)`) is valid Postgres but
    // pg-mem 3.0.14 cannot parse `e.*` with a subquery (see the file
    // header) — count the rows directly instead.
    const counted = row<{ n: number }>(
      getDb().prepare(`SELECT COUNT(*) AS n FROM events WHERE id = ?`).get(DEMO_EVENT_ID),
    );
    expect(counted?.n).toBe(1);
    const total = row<{ n: number }>(
      getDb().prepare(`SELECT COUNT(*) AS n FROM events`).get(),
    );
    expect(total?.n).toBe(1);
  });

  it("reset restores ONLY the demo event to pristine", () => {
    // Fill the demo hall a little…
    const [guest] = saveGuests(DEMO_EVENT_ID, [{ name: "Demo Guest", partySize: 1 }]);
    const seat = listSeats(DEMO_EVENT_ID)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    // …and fill a DIFFERENT event too, to prove the reset is scoped.
    const other = makePgEvent(`Other ${Date.now()}`);
    const [otherGuest] = saveGuests(other.id, [{ name: "Other Guest", partySize: 1 }]);
    holdSeat(otherGuest.id, listSeats(other.id)[0].id);
    confirmBooking(otherGuest.id, "Vegetarian", null);

    expect(resetDemoEvent()).toBe(true);
    expect(listGuests(DEMO_EVENT_ID)).toHaveLength(0);
    expect(listSeats(DEMO_EVENT_ID).every((s) => s.status === "FREE")).toBe(true);
    expect(getGuestById(guest.id)).toBeUndefined();
    // The other event is untouched.
    expect(getGuestById(otherGuest.id)?.status).toBe("CONFIRMED");
    expect(listSeats(other.id).some((s) => s.status === "BOOKED")).toBe(true);
  });
});

describe("booking engine on the Postgres path", () => {
  it("holds, then confirms + books in one step, with meal and status", () => {
    const event = makePgEvent(`PG Dinner ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "PG Guest", partySize: 2 }]);
    // v2.5 (A2): a party of 2 confirms 2 seats.
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    const { seat: held, holdExpiresAt } = holdSeat(guest.id, seats[0].id);
    holdSeat(guest.id, seats[1].id);
    expect(held.status).toBe("HELD");
    expect(new Date(holdExpiresAt).getTime() - Date.now()).toBeGreaterThan(
      4 * 60_000,
    );
    const result = confirmBooking(guest.id, "Vegetarian", "No nuts");
    expect(result.seats).toHaveLength(2);
    expect(listSeats(event.id).find((s) => s.id === seats[0].id)?.status).toBe("BOOKED");
    expect(getGuestById(guest.id)?.status).toBe("CONFIRMED");
    expect(getGuestById(guest.id)?.meal).toBe("Vegetarian");
  });

  it("the conditional UPDATE lets exactly one hold win on a seat", () => {
    const event = makePgEvent(`PG Race ${Date.now()}`);
    const [a, b] = saveGuests(event.id, [
      { name: "Guest A", partySize: 1 },
      { name: "Guest B", partySize: 1 },
    ]);
    const seat = listSeats(event.id)[0];
    holdSeat(a.id, seat.id);
    // The loser's conditional UPDATE matches zero rows and fails —
    // the same statement that is atomic on real Postgres.
    expect(() => holdSeat(b.id, seat.id)).toThrow(BookingError);
    // Even after A confirms, B still cannot take the seat.
    confirmBooking(a.id, "Meat", null);
    expect(() => holdSeat(b.id, seat.id)).toThrow(BookingError);
    expect(listSeats(event.id).filter((s) => s.status === "BOOKED")).toHaveLength(1);
  });

  it("decline releases the seat and the booking", () => {
    const event = makePgEvent(`PG Decline ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Decliner", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    declineInvitation(guest.id);
    expect(getGuestById(guest.id)?.status).toBe("DECLINED");
    expect(listSeats(event.id).find((s) => s.id === seat.id)?.status).toBe("FREE");
  });

  it("VIP assign + confirm books the reserved seat with a meal", () => {
    const event = makePgEvent(`PG VIP ${Date.now()}`);
    const [vip] = saveGuests(event.id, [{ name: "VIP Guest", partySize: 1 }]);
    const seat = listSeats(event.id).find((s) => s.tableLabel === "T-01")!;
    assignSeatToGuest(event.id, vip.id, seat.id);
    expect(listSeats(event.id).find((s) => s.id === seat.id)?.status).toBe("BOOKED");
    const result = confirmBooking(vip.id, "Vegetarian", null);
    expect(result.seats).toHaveLength(1);
    expect(getGuestById(vip.id)?.status).toBe("CONFIRMED");
  });

  it("mealBookingCounts counts per SEAT on the Postgres path (A9 guard)", () => {
    // v2.5 live verification caught it: the A9 meal-delete guard
    // 400'd on live Postgres with `column reference "meal" is
    // ambiguous` — bookings AND guests both carry a `meal` column,
    // and the query selected it bare. SQLite resolved it silently,
    // so the SQLite tests never saw it. A 4-seat Meat booking must
    // count as Meat × 4 here, on the pg path.
    const event = makePgEvent(`PG Meals ${Date.now()}`);
    const [four] = saveGuests(event.id, [{ name: "Four", partySize: 4 }]);
    const [two] = saveGuests(event.id, [{ name: "Two", partySize: 2 }]);
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    for (const s of seats.slice(0, 4)) holdSeat(four.id, s.id);
    confirmBooking(four.id, "Meat", null);
    for (const s of seats.slice(4, 6)) holdSeat(two.id, s.id);
    confirmBooking(two.id, "Vegetarian", null);
    expect(mealBookingCounts(event.id)).toEqual({ Meat: 4, Vegetarian: 2 });
  });

  it("the SUM/CASE + NOT IN + CAST shapes work on Postgres", () => {
    // suggestSeating() itself cannot run on pg-mem 3.0.14: its
    // `SELECT t.*, COUNT... GROUP BY t.id` is valid Postgres but
    // pg-mem cannot parse `t.*` with a GROUP BY (see the file
    // header). The dialect constructs it relies on are proven here
    // with explicit columns, against real service data.
    const event = makePgEvent(`PG Suggest ${Date.now()}`);
    saveGuests(event.id, [
      { name: "Family One", partySize: 4 },
      { name: "Family Two", partySize: 2 },
    ]);
    const tables = rows<{ id: string; label: string; total: number; free: number }>(
      getDb()
        .prepare(
          `SELECT t.id, t.label, COUNT(s.id) AS total,
                  SUM(CASE WHEN s.status = 'FREE' THEN 1 ELSE 0 END) AS free
           FROM tables t JOIN seats s ON s.table_id = t.id
           WHERE t.event_id = ? AND t.vip = 0
           GROUP BY t.id, t.label ORDER BY free DESC, t.label`,
        )
        .all(event.id),
    );
    expect(tables.length).toBeGreaterThan(0);
    expect(typeof tables[0].free).toBe("number");
    expect(tables[0].free).toBe(tables[0].total);
    const unseated = rows<{ id: string }>(
      getDb()
        .prepare(
          `SELECT id FROM guests
           WHERE event_id = ? AND status = 'INVITED'
             AND id NOT IN (SELECT DISTINCT booked_by_guest_id FROM seats WHERE booked_by_guest_id IS NOT NULL)`,
        )
        .all(event.id),
    );
    expect(unseated).toHaveLength(2);
    const ordered = rows<{ label: string }>(
      getDb()
        .prepare(
          `SELECT label FROM seats WHERE event_id = ? ORDER BY CAST(label AS INTEGER)`,
        )
        .all(event.id),
    );
    expect(ordered[0].label).toBe("1");
    expect(ordered[ordered.length - 1].label).toBe("20");
  });
});

describe("check-in on the Postgres path", () => {
  it("second scan returns the ORIGINAL entry time, never double-counts", () => {
    const event = makePgEvent(`PG Door ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Arriving", partySize: 1 }]);
    // v2.5 (A6): check-in refuses a guest with no confirmed booking,
    // so the guest confirms first — exactly as the door flow requires.
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    const first = checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const second = checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:05:00.000Z",
    });
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.alreadyEntered).toBe(false);
      expect(second.alreadyEntered).toBe(true);
      expect(second.enteredAt).toBe(first.enteredAt);
      expect(second.enteredAt).toBe("2027-03-12T19:02:00.000Z");
    }
    expect(getGuestById(guest.id)?.status).toBe("ARRIVED");
  });

  it("replaying the same operation id is a no-op", () => {
    const event = makePgEvent(`PG Replay ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Replayer", partySize: 1 }]);
    // v2.5 (A6): see above — confirm before checking in.
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    const operationId = newOperationId();
    const first = checkIn({
      operationId,
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const replay = checkIn({
      operationId,
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(first.ok && replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(replay.enteredAt).toBe(first.enteredAt);
      expect(replay.alreadyEntered).toBe(true);
    }
  });
});

describe("delete event on the Postgres path", () => {
  it("deletes an event WITH a confirmed booking and a check-in (v2.2.1)", () => {
    // Regression test for the live bug found by the v2.2 deploy:
    // bookings.seat_id has NO ON DELETE CASCADE, so deleting the
    // event cascaded to the seats while a booking still referenced
    // one — Postgres refused with a foreign-key violation and the
    // whole transaction rolled back. SQLite never enforces FKs, so
    // the SQLite suite passed while live Neon failed. This test runs
    // on pg-mem, which DOES enforce FKs — it fails on the old code.
    const event = makePgEvent(`PG Delete ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Booked Guest", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    holdSeat(guest.id, seat.id);
    confirmBooking(guest.id, "Meat", null);
    const scanned = checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(scanned.ok).toBe(true);
    expect(deleteEvent(event.id)).toBe(true);
    expect(getEvent(event.id)).toBeUndefined();
    expect(
      row<{ n: number }>(
        getDb().prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        getDb().prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        getDb().prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        getDb().prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
  });
});

describe("venues + counts on the Postgres path", () => {
  it("INSERT OR IGNORE seeds the venues exactly once", () => {
    expect(listVenues()).toHaveLength(9); // v2.6: 4 original + 5 hall types
    expect(listVenues()).toHaveLength(9); // v2.6: 4 original + 5 hall types
    expect(listVenues().map((v) => v.id).sort()).toEqual([
      "banquet-hall",
      "cabaret-hall",
      "gala-hall",
      "garden-hall",
      "garden-terrace",
      "grand-hall",
      "metropolitan-ballroom",
      "summit-hall",
      "theatre-hall",
    ]);
  });

  it("COUNT(*) returns a number, not a string", () => {
    const event = makePgEvent(`PG Counts ${Date.now()}`);
    saveGuests(event.id, [{ name: "Counter", partySize: 1 }]);
    const counted = row<{ n: number }>(
      getDb().prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
    );
    expect(typeof counted?.n).toBe("number");
    expect(counted?.n).toBe(120);
    const stats = eventStats(event.id);
    expect(typeof stats.invited).toBe("number");
    expect(stats.invited).toBe(1);
    const guests = row<{ n: number }>(
      getDb().prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
    );
    expect(typeof guests?.n).toBe("number");
    expect(guests?.n).toBe(1);
  });
});

describe("transactions on the Postgres path", () => {
  it("a throwing transaction rolls everything back", () => {
    const event = makePgEvent(`PG Rollback ${Date.now()}`);
    const guestId = newId();
    expect(() =>
      withTransaction((tx) => {
        tx.prepare(
          `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
           VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
        ).run(guestId, event.id, "Ghost", "tok", "code", new Date().toISOString());
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(getGuestById(guestId)).toBeUndefined();
  });

  it("a successful transaction commits", () => {
    const event = makePgEvent(`PG Commit ${Date.now()}`);
    const guestId = newId();
    withTransaction((tx) => {
      tx.prepare(
        `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
         VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
      ).run(guestId, event.id, "Committed", "tok", "code", new Date().toISOString());
    });
    expect(getGuestById(guestId)?.name).toBe("Committed");
  });

  it("nested withTransaction is refused explicitly", () => {
    expect(() =>
      withTransaction(() => withTransaction(() => "inner")),
    ).toThrow(/Nested transactions/);
  });
});

describe("bridge cold-start behaviour (Vercel, 2026-12-02)", () => {
  it("waits 30s for the first ping by default — a cold worker needs more than 5s", () => {
    expect(DEFAULT_PING_TIMEOUT_MS).toBe(30_000);
  });

  it("resolvePgModulePath returns a real filesystem path whose package.json exists", () => {
    // Regression test for the first live deploy: Webpack rewrote
    // require.resolve("pg") into a bare module id (a NUMBER), so the
    // worker did require(42449), died at startup, and every ping
    // timed out. A path must be a string that exists on disk.
    const p = resolvePgModulePath();
    expect(typeof p).toBe("string");
    expect(existsSync(join(p, "package.json"))).toBe(true);
  });

  it("a real pg-mode worker starts with the resolved path (connection fails, ping does not)", () => {
    // The worker requires pg and answers its ping; only the actual
    // query fails, because nothing listens on port 1. If the worker
    // could not start, this would throw a ping timeout instead.
    const bridge = createSyncPgClient({
      mode: "pg",
      connectionString: "postgresql://127.0.0.1:1/nowhere",
      pgModulePath: resolvePgModulePath(),
    });
    try {
      expect(() => bridge.query("SELECT 1")).toThrow(/ECONNREFUSED/);
    } finally {
      bridge.close();
    }
  });

  it("a worker that cannot start reports the real cause at once, instead of a ping timeout", () => {
    // A worker whose pg module path does not exist keeps the startup
    // error and answers it to the first message. The 5s ping timeout
    // here is far above worker boot time (~150ms) and far below the
    // 30s default: the init error must arrive on the first attempt,
    // not after a timeout + retry.
    const bridge = createSyncPgClient(
      {
        mode: "pg",
        connectionString: "postgresql://127.0.0.1:1/nowhere",
        pgModulePath: "/nonexistent/pg",
      },
      { pingTimeoutMs: 5000 },
    );
    const started = Date.now();
    try {
      expect(() => bridge.query("SELECT 1")).toThrow(
        /Postgres worker failed to start/,
      );
    } finally {
      bridge.close();
    }
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe("shared rate limiting on the Postgres path (v2.5, B)", () => {
  it("the 61st attempt in a minute is rejected — the counter is shared, not per instance", () => {
    // Live verification proved the in-memory limiter never trips on
    // serverless (70 rapid check-ins, zero 429s — the burst spread
    // across instances). The counter now lives in the shared DB:
    // 60 allowed, the 61st rejected with a Retry-After.
    const key = `checkin:pg-test:${Date.now()}`;
    for (let i = 0; i < 60; i++) {
      expect(checkRateLimit(key, 60, 60_000).allowed).toBe(true);
    }
    const denied = checkRateLimit(key, 60, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("a different key has its own budget", () => {
    const key = `checkin:pg-test-other:${Date.now()}`;
    expect(checkRateLimit(key, 60, 60_000).allowed).toBe(true);
    expect(checkRateLimit(`checkin:pg-test-third:${Date.now()}`, 60, 60_000).allowed).toBe(true);
  });
});
