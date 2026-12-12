/**
 * Wave 5, P1-6 — consistent snapshot (src/lib/backup.ts).
 *
 * dumpDatabase reads ~20 tables one by one. Without a snapshot, a
 * writer committing between two table reads tears the dump: a
 * booking lands in the dump whose guest was read a moment earlier
 * (absent), or a seat reads BOOKED whose booking was read a moment
 * later (absent). The writer below inserts guest+booking pairs in
 * ONE transaction each, so any dump that contains half a pair is a
 * torn snapshot by construction. These tests FAIL on the old code
 * (sequential reads, no transaction) and PASS on the new code
 * (one transaction: BEGIN IMMEDIATE on SQLite, REPEATABLE READ on
 * Postgres). SQLite here; the REAL-Postgres version lives in
 * tests/realpg-wave5.test.ts (pg-mem has no concurrent writers, so
 * there is nothing to tear there).
 */
import { describe, expect, it } from "vitest";
import { withTransaction } from "@/lib/db";
import { newId } from "@/lib/tokens";
import { useTempDb, makeEvent } from "./setup";
import { dumpDatabase } from "@/lib/backup";
import { listSeats } from "@/features/seating";

await useTempDb();

interface DumpIntegrity {
  violations: string[];
}

/** Every booking's guest + seat must be in the dump, agreeing with it. */
function checkDumpIntegrity(file: Awaited<ReturnType<typeof dumpDatabase>>): DumpIntegrity {
  const violations: string[] = [];
  const guests = new Map((file.tables.guests ?? []).map((g) => [g.id as string, g]));
  const seats = new Map((file.tables.seats ?? []).map((s) => [s.id as string, s]));
  for (const b of file.tables.bookings ?? []) {
    const guest = guests.get(b.guest_id as string);
    if (!guest) violations.push(`booking ${b.id} has guest ${b.guest_id} missing from the dump`);
    const seat = seats.get(b.seat_id as string);
    if (!seat) {
      violations.push(`booking ${b.id} has seat ${b.seat_id} missing from the dump`);
      continue;
    }
    if (seat.status !== "BOOKED") {
      violations.push(`booking ${b.id} exists but its seat ${b.seat_id} reads ${seat.status} in the dump`);
    }
    if (seat.booked_by_guest_id !== b.guest_id) {
      violations.push(`booking ${b.id} guest ${b.guest_id} but its seat reads booked_by ${seat.booked_by_guest_id}`);
    }
  }
  for (const s of file.tables.seats ?? []) {
    if (s.status === "BOOKED") {
      const booking = (file.tables.bookings ?? []).find((b) => b.seat_id === s.id);
      if (!booking) violations.push(`seat ${s.id} reads BOOKED but no booking for it is in the dump`);
      else if (booking.guest_id !== s.booked_by_guest_id) {
        violations.push(`seat ${s.id} booked_by ${s.booked_by_guest_id} but its booking names ${booking.guest_id}`);
      }
    }
  }
  return { violations };
}

describe("P1-6 consistent snapshot (SQLite)", () => {
  it("a dump never contains half a guest+booking pair while writers run", async () => {
    const event = await makeEvent(`Snapshot ${Date.now()}`);
    const seats = await listSeats(event.id);
    let pairCount = 0;
    let stop = false;

    // Writer: one guest + one booking + the seat update, in ONE
    // transaction per pair, as fast as the loop goes. It stops when
    // the seats run out (120 per event) or the dumps finish.
    const writer = (async () => {
      while (!stop && pairCount < seats.length) {
        const i = pairCount;
        pairCount++;
        const guestId = newId();
        const seat = seats[i]!;
        const now = new Date().toISOString();
        await withTransaction(async (tx) => {
          await tx
            .prepare(
              `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
               VALUES (?, ?, ?, 1, ?, ?, 'INVITED', 'choose', 'private', 1, ?)`,
            )
            .run(guestId, event.id, `Pair ${i}`, `tok-${guestId}`, `code-${guestId}`, now);
          await tx
            .prepare(`INSERT INTO bookings (id, guest_id, seat_id, meal, created_at) VALUES (?, ?, ?, ?, ?)`)
            .run(newId(), guestId, seat.id, "Meat", now);
          await tx
            .prepare(`UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`)
            .run(guestId, seat.id);
        });
      }
    })();

    // Reader: 25 dumps while the writer runs; every dump must be
    // internally consistent (each pair wholly in or wholly out).
    let totalViolations: string[] = [];
    let dumps = 0;
    for (let d = 0; d < 25; d++) {
      const file = await dumpDatabase();
      dumps++;
      totalViolations = totalViolations.concat(checkDumpIntegrity(file).violations);
    }
    stop = true;
    await writer;
    expect(dumps).toBe(25);
    expect(pairCount).toBeGreaterThan(0);
    expect(totalViolations).toEqual([]);
  }, 30_000);

  it("two dumps with no writes between them are identical", async () => {
    const first = await dumpDatabase();
    const second = await dumpDatabase();
    expect(second.checksum).toBe(first.checksum);
    expect(second.counts).toEqual(first.counts);
  });
});
