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
  getDb,
  row,
  rows,
  translateSqliteToPg,
  withTransaction,
} from "@/lib/db";
import { createPgPool } from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import { checkRateLimit } from "@/lib/rate-limit";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent } from "@/features/events";
import {
  createEvent,
  deleteEvent,
  eventStats,
  getEvent,
  mealBookingCounts,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { getGuestById, listGuests, saveGuests } from "@/features/guests";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  holdSeat,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { checkIn } from "@/lib/checkin";
import { listVenues } from "@/features/seating";
import { newId, newOperationId } from "@/lib/tokens";
import type { Event } from "@/lib/types";

const require = createRequire(import.meta.url);

beforeAll(async () => {
  // The pg adapter, backed by pg-mem, injected as the singleton the
  // service layer reads. No DATABASE_URL, no server, no network.
  await __setDbForTests(await createPgMemAdapter());
});

afterAll(async () => {
  await closeDb();
});

async function makePgEvent(name: string): Promise<Event> {
  return await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
}

describe("SQL dialect translation", () => {
  it("rewrites ? placeholders to $1, $2, … in order", async () => {
    expect(
      translateSqliteToPg(
        "UPDATE seats SET status = ? WHERE id = ? AND event_id = ?",
      ),
    ).toBe("UPDATE seats SET status = $1 WHERE id = $2 AND event_id = $3");
  });

  it("leaves a ? inside a string literal untouched", async () => {
    expect(
      translateSqliteToPg(
        "SELECT * FROM guests WHERE note = 'what?' AND id = ?",
      ),
    ).toBe("SELECT * FROM guests WHERE note = 'what?' AND id = $1");
  });

  it("rewrites INSERT OR IGNORE to ON CONFLICT DO NOTHING", async () => {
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
  it("reset returns false when there is no demo event yet", async () => {
    expect(await resetDemoEvent()).toBe(false);
  });

  it("seeds the demo event with the fixed id, 120 seats, 0 guests", async () => {
    const seeded = await ensureDemoSeeded();
    expect(seeded).not.toBeNull();
    expect(seeded!.event.id).toBe(DEMO_EVENT_ID);
    expect(seeded!.event.name).toBe("Meridian Labs Annual Dinner");
    expect(await listSeats(DEMO_EVENT_ID)).toHaveLength(120);
    expect(await listGuests(DEMO_EVENT_ID)).toHaveLength(0);
    expect((await getEvent(DEMO_EVENT_ID))?.id).toBe(DEMO_EVENT_ID);
  });

  it("seeding twice is a no-op", async () => {
    expect(await ensureDemoSeeded()).toBeNull();
    // await listEvents() is not used here: its correlated subquery
    // (`SELECT e.*, (SELECT COUNT(*) ...)`) is valid Postgres but
    // pg-mem 3.0.14 cannot parse `e.*` with a subquery (see the file
    // header) — count the rows directly instead.
    const counted = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events WHERE id = ?`).get(DEMO_EVENT_ID),
    );
    expect(counted?.n).toBe(1);
    const total = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM events`).get(),
    );
    expect(total?.n).toBe(1);
  });

  it("reset restores ONLY the demo event to pristine", async () => {
    // Fill the demo hall a little…
    const [guest] = await saveGuests(DEMO_EVENT_ID, [{ name: "Demo Guest", partySize: 1 }]);
    const seat = (await listSeats(DEMO_EVENT_ID))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    // …and fill a DIFFERENT event too, to prove the reset is scoped.
    const other = await makePgEvent(`Other ${Date.now()}`);
    const [otherGuest] = await saveGuests(other.id, [{ name: "Other Guest", partySize: 1 }]);
    await holdSeat(otherGuest.id, (await listSeats(other.id))[0].id);
    await confirmBooking(otherGuest.id, "Vegetarian", null);

    expect(await resetDemoEvent()).toBe(true);
    expect(await listGuests(DEMO_EVENT_ID)).toHaveLength(0);
    expect((await listSeats(DEMO_EVENT_ID)).every((s) => s.status === "FREE")).toBe(true);
    expect(await getGuestById(guest.id)).toBeUndefined();
    // The other event is untouched.
    expect((await getGuestById(otherGuest.id))?.status).toBe("CONFIRMED");
    expect((await listSeats(other.id)).some((s) => s.status === "BOOKED")).toBe(true);
  });
});

describe("booking engine on the Postgres path", () => {
  it("holds, then confirms + books in one step, with meal and status", async () => {
    const event = await makePgEvent(`PG Dinner ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "PG Guest", partySize: 2 }]);
    // v2.5 (A2): a party of 2 confirms 2 seats.
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    const { seat: held, holdExpiresAt } = await holdSeat(guest.id, seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    expect(held.status).toBe("HELD");
    expect(new Date(holdExpiresAt).getTime() - Date.now()).toBeGreaterThan(
      4 * 60_000,
    );
    const result = await confirmBooking(guest.id, "Vegetarian", "No nuts");
    expect(result.seats).toHaveLength(2);
    expect((await listSeats(event.id)).find((s) => s.id === seats[0].id)?.status).toBe("BOOKED");
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    expect((await getGuestById(guest.id))?.meal).toBe("Vegetarian");
  });

  it("the conditional UPDATE lets exactly one hold win on a seat", async () => {
    const event = await makePgEvent(`PG Race ${Date.now()}`);
    const [a, b] = await saveGuests(event.id, [
      { name: "Guest A", partySize: 1 },
      { name: "Guest B", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(a.id, seat.id);
    // The loser's conditional UPDATE matches zero rows and fails —
    // the same statement that is atomic on real Postgres.
    await expect(holdSeat(b.id, seat.id)).rejects.toThrow(BookingError);
    // Even after A confirms, B still cannot take the seat.
    await confirmBooking(a.id, "Meat", null);
    await expect(holdSeat(b.id, seat.id)).rejects.toThrow(BookingError);
    expect((await listSeats(event.id)).filter((s) => s.status === "BOOKED")).toHaveLength(1);
  });

  it("decline releases the seat and the booking", async () => {
    const event = await makePgEvent(`PG Decline ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Decliner", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    await declineInvitation(guest.id);
    expect((await getGuestById(guest.id))?.status).toBe("DECLINED");
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
  });

  it("VIP assign + confirm books the reserved seat with a meal", async () => {
    const event = await makePgEvent(`PG VIP ${Date.now()}`);
    const [vip] = await saveGuests(event.id, [{ name: "VIP Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.tableLabel === "T-01")!;
    await assignSeatToGuest(event.id, vip.id, seat.id);
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("BOOKED");
    const result = await confirmBooking(vip.id, "Vegetarian", null);
    expect(result.seats).toHaveLength(1);
    expect((await getGuestById(vip.id))?.status).toBe("CONFIRMED");
  });

  it("mealBookingCounts counts per SEAT on the Postgres path (A9 guard)", async () => {
    // v2.5 live verification caught it: the A9 meal-delete guard
    // 400'd on live Postgres with `column reference "meal" is
    // ambiguous` — bookings AND guests both carry a `meal` column,
    // and the query selected it bare. SQLite resolved it silently,
    // so the SQLite tests never saw it. A 4-seat Meat booking must
    // count as Meat × 4 here, on the pg path.
    const event = await makePgEvent(`PG Meals ${Date.now()}`);
    const [four] = await saveGuests(event.id, [{ name: "Four", partySize: 4 }]);
    const [two] = await saveGuests(event.id, [{ name: "Two", partySize: 2 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    for (const s of seats.slice(0, 4)) await holdSeat(four.id, s.id);
    await confirmBooking(four.id, "Meat", null);
    for (const s of seats.slice(4, 6)) await holdSeat(two.id, s.id);
    await confirmBooking(two.id, "Vegetarian", null);
    expect(await mealBookingCounts(event.id)).toEqual({ Meat: 4, Vegetarian: 2 });
  });

  it("the SUM/CASE + NOT IN + CAST shapes work on Postgres", async () => {
    // await suggestSeating() itself cannot run on pg-mem 3.0.14: its
    // `SELECT t.*, COUNT... GROUP BY t.id` is valid Postgres but
    // pg-mem cannot parse `t.*` with a GROUP BY (see the file
    // header). The dialect constructs it relies on are proven here
    // with explicit columns, against real service data.
    const event = await makePgEvent(`PG Suggest ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Family One", partySize: 4 },
      { name: "Family Two", partySize: 2 },
    ]);
    const tables = rows<{ id: string; label: string; total: number; free: number }>(
      await (await getDb()).prepare(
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
      await (await getDb()).prepare(
          `SELECT id FROM guests
           WHERE event_id = ? AND status = 'INVITED'
             AND id NOT IN (SELECT DISTINCT booked_by_guest_id FROM seats WHERE booked_by_guest_id IS NOT NULL)`,
        )
        .all(event.id),
    );
    expect(unseated).toHaveLength(2);
    const ordered = rows<{ label: string }>(
      await (await getDb()).prepare(
          `SELECT label FROM seats WHERE event_id = ? ORDER BY CAST(label AS INTEGER)`,
        )
        .all(event.id),
    );
    expect(ordered[0].label).toBe("1");
    expect(ordered[ordered.length - 1].label).toBe("20");
  });
});

describe("check-in on the Postgres path", () => {
  it("second scan returns the ORIGINAL entry time, never double-counts", async () => {
    const event = await makePgEvent(`PG Door ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Arriving", partySize: 1 }]);
    // v2.5 (A6): check-in refuses a guest with no confirmed booking,
    // so the guest confirms first — exactly as the door flow requires.
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const first = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const second = await checkIn({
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
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
  });

  it("replaying the same operation id is a no-op", async () => {
    const event = await makePgEvent(`PG Replay ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Replayer", partySize: 1 }]);
    // v2.5 (A6): see above — confirm before checking in.
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const operationId = newOperationId();
    const first = await checkIn({
      operationId,
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const replay = await checkIn({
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
  it("deletes an event WITH a confirmed booking and a check-in (v2.2.1)", async () => {
    // Regression test for the live bug found by the v2.2 deploy:
    // bookings.seat_id has NO ON DELETE CASCADE, so deleting the
    // event cascaded to the seats while a booking still referenced
    // one — Postgres refused with a foreign-key violation and the
    // whole transaction rolled back. SQLite never enforces FKs, so
    // the SQLite suite passed while live Neon failed. This test runs
    // on pg-mem, which DOES enforce FKs — it fails on the old code.
    const event = await makePgEvent(`PG Delete ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Booked Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const scanned = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(scanned.ok).toBe(true);
    expect(await deleteEvent(event.id)).toBe(true);
    expect(await getEvent(event.id)).toBeUndefined();
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`).get(guest.id),
      )?.n,
    ).toBe(0);
    expect(
      row<{ n: number }>(
        await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
      )?.n,
    ).toBe(0);
  });
});

describe("venues + counts on the Postgres path", () => {
  it("INSERT OR IGNORE seeds the venues exactly once", async () => {
    expect(await listVenues()).toHaveLength(7); // v2.23: 3 original + 4 hall types
    expect(await listVenues()).toHaveLength(7); // v2.23: 3 original + 4 hall types
    expect((await listVenues()).map((v) => v.id).sort()).toEqual([
      "banquet-hall",
      "cabaret-hall",
      "gala-hall",
      "garden-hall",
      "garden-terrace",
      "grand-hall",
      "metropolitan-ballroom",
    ]);
  });

  it("COUNT(*) returns a number, not a string", async () => {
    const event = await makePgEvent(`PG Counts ${Date.now()}`);
    await saveGuests(event.id, [{ name: "Counter", partySize: 1 }]);
    const counted = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ?`).get(event.id),
    );
    expect(typeof counted?.n).toBe("number");
    expect(counted?.n).toBe(120);
    const stats = await eventStats(event.id);
    expect(typeof stats.invited).toBe("number");
    expect(stats.invited).toBe(1);
    const guests = row<{ n: number }>(
      await (await getDb()).prepare(`SELECT COUNT(*) AS n FROM guests WHERE event_id = ?`).get(event.id),
    );
    expect(typeof guests?.n).toBe("number");
    expect(guests?.n).toBe(1);
  });
});

describe("transactions on the Postgres path", () => {
  it("a throwing transaction rolls everything back", async () => {
    const event = await makePgEvent(`PG Rollback ${Date.now()}`);
    const guestId = newId();
    await expect(withTransaction(async (tx) => {
        await tx.prepare(
          `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
           VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
        ).run(guestId, event.id, "Ghost", "tok", "code", new Date().toISOString());
        throw new Error("boom");
      }),).rejects.toThrow("boom");
    expect(await getGuestById(guestId)).toBeUndefined();
  });

  it("a successful transaction commits", async () => {
    const event = await makePgEvent(`PG Commit ${Date.now()}`);
    const guestId = newId();
    await withTransaction(async (tx) => {
      await tx.prepare(
        `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
         VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
      ).run(guestId, event.id, "Committed", "tok", "code", new Date().toISOString());
    });
    expect((await getGuestById(guestId))?.name).toBe("Committed");
  });

  it("nested withTransaction is refused explicitly", async () => {
    await expect(
      withTransaction(async () => {
        await withTransaction(async () => "inner");
      }),
    ).rejects.toThrow(/Nested transactions/);
  });
});

describe("async pg pool behaviour (replaces the deleted bridge)", () => {
  it("createPgPool is lazy: construction never connects, a bad host fails the QUERY, not startup", async () => {
    // The old bridge died at startup when its worker could not start
    // (first live deploy, 2026-12-02) and the main thread, blocked in
    // Atomics.wait, could only report a ping timeout. The async Pool
    // constructs instantly and fails only the query that needs the
    // connection — and it fails fast (ECONNREFUSED, no 30s wait).
    const pool = createPgPool("postgresql://127.0.0.1:1/nowhere");
    try {
      await expect(pool.query("SELECT 1")).rejects.toThrow(/ECONNREFUSED/);
    } finally {
      await pool.end();
    }
  });

  it("the pool is sized for serverless: at most 2 connections per instance", async () => {
    const pool = createPgPool("postgresql://127.0.0.1:1/nowhere");
    try {
      expect(pool.options.max).toBe(2);
    } finally {
      void pool.end();
    }
  });

  it("concurrent queries on one pg adapter do not block each other", async () => {
    // The property the bridge could never have: two queries in flight
    // at once, both resolving. (On pg-mem both run against one
    // in-memory DB, so this proves the async path, not true
    // multi-connection parallelism — the real-Postgres proof is the
    // local Postgres run + the live Neon probe in the round report.)
    const db = await getDb();
    const [a, b] = await Promise.all([
      db.prepare(`SELECT COUNT(*) AS n FROM events`).get(),
      db.prepare(`SELECT COUNT(*) AS n FROM guests`).get(),
    ]);
    expect(typeof (a as { n: number }).n).toBe("number");
    expect(typeof (b as { n: number }).n).toBe("number");
  });
});

describe("shared rate limiting on the Postgres path (v2.5, B)", () => {
  it("the 61st attempt in a minute is rejected — the counter is shared, not per instance", async () => {
    // Live verification proved the in-memory limiter never trips on
    // serverless (70 rapid check-ins, zero 429s — the burst spread
    // across instances). The counter now lives in the shared DB:
    // 60 allowed, the 61st rejected with a Retry-After.
    const key = `checkin:pg-test:${Date.now()}`;
    for (let i = 0; i < 60; i++) {
      expect((await checkRateLimit(key, 60, 60_000)).allowed).toBe(true);
    }
    const denied = await checkRateLimit(key, 60, 60_000);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("a different key has its own budget", async () => {
    const key = `checkin:pg-test-other:${Date.now()}`;
    expect((await checkRateLimit(key, 60, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(`checkin:pg-test-third:${Date.now()}`, 60, 60_000)).allowed).toBe(true);
  });
});
