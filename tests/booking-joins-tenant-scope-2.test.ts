/**
 * Lane B — remaining one-sided joins in booking-change /
 * booking-suggest (follow-up to booking-join-tenant-scope.test.ts).
 * Composite FKs (010/011) refuse cross-event rows today, but a
 * corrupt or pre-composite-FK legacy row must still never leak a
 * foreign table/seat label, inflate a party count, steer a
 * suggestion, or break the legitimate flow in this event.
 * bookings.event_id is never named by the fixed queries (it does
 * not exist on pre-010 schemas); guests/seats/tables event_id do
 * (000 baseline).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  changeSeatAndMeal,
  listSeats,
  listTables,
  suggestSeating,
} from "@/features/seating";
import { saveGuests } from "@/features/guests";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

async function insertBooking(guestId: string, seatId: string, eventId: string) {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id)
       VALUES (?, ?, ?, NULL, ?, ?)`,
    )
    .run(`bk-${uniq()}`, guestId, seatId, new Date().toISOString(), eventId);
}

/** Plant the corrupt legacy row the composite FKs would refuse. */
async function withFkOff(fn: () => Promise<void>) {
  const db = await getDb();
  await db.prepare("PRAGMA foreign_keys = OFF").run();
  try {
    await fn();
  } finally {
    await db.prepare("PRAGMA foreign_keys = ON").run();
  }
}

async function confirm(guestId: string) {
  const db = await getDb();
  await db.prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`).run(guestId);
}

async function bookSeat(seatId: string, guestId: string) {
  const db = await getDb();
  await db
    .prepare(`UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`)
    .run(guestId, seatId);
}

/** Round non-VIP tables with at least `minSeats` seats, most seats first. */
async function roundTables(eventId: string, minSeats: number) {
  const tables = (await listTables(eventId)).filter((t) => !t.vip && t.kind === "round");
  const seats = await listSeats(eventId);
  const byTable = new Map<string, typeof seats>();
  for (const s of seats) byTable.set(s.tableId, [...(byTable.get(s.tableId) ?? []), s]);
  return tables
    .map((t) => ({ table: t, seats: (byTable.get(t.id) ?? []).sort((a, b) => Number(a.label) - Number(b.label)) }))
    .filter((x) => x.seats.length >= minSeats)
    .sort((a, b) => b.seats.length - a.seats.length || a.table.label.localeCompare(b.table.label));
}

describe("booking-change tenant scope (lane B)", () => {
  it("a corrupt booking on a foreign seat alone is no booking to change, and leaks no foreign label", async () => {
    const eventA = await makeEvent(`JoinB A ${uniq()}`);
    const eventB = await makeEvent(`JoinB B ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Corrupt Only", partySize: 1 }]);
    await confirm(guest.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db.prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`).run(foreignSeat.tableId);
    await withFkOff(async () => {
      await insertBooking(guest.id, foreignSeat.id, eventA.id);
      await bookSeat(foreignSeat.id, guest.id);
    });

    await expect(changeSeatAndMeal(guest.id, [], "Meat dish")).rejects.toThrowError(
      /no booked seats/,
    );
  });

  it("a corrupt extra booking neither inflates the party count nor is mutated; the legit change works", async () => {
    const eventA = await makeEvent(`JoinB C ${uniq()}`);
    const eventB = await makeEvent(`JoinB D ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Legit Plus Corrupt", partySize: 1 }]);
    await confirm(guest.id);
    const seatsA = await listSeats(eventA.id);
    const legitSeat = seatsA[0];
    const target = seatsA.find((s) => s.tableId !== legitSeat.tableId)!;
    await insertBooking(guest.id, legitSeat.id, eventA.id);
    await bookSeat(legitSeat.id, guest.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db.prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`).run(foreignSeat.tableId);
    await withFkOff(async () => {
      await insertBooking(guest.id, foreignSeat.id, eventA.id);
      await bookSeat(foreignSeat.id, guest.id);
    });

    // One legit seat, so a one-seat change must pass (pre-fix the
    // corrupt row made this PARTY_SHORTFALL: "covers 2 seat(s)").
    const moved = await changeSeatAndMeal(guest.id, [target.id], "Vegetarian dish");
    expect(moved.seats).toEqual([{ tableLabel: target.tableLabel, seatLabel: target.label }]);

    // Meal-only re-read (in-transaction fetch) sees the same one seat.
    const mealOnly = await changeSeatAndMeal(guest.id, [], "Meat dish");
    expect(mealOnly.seats).toEqual([{ tableLabel: target.tableLabel, seatLabel: target.label }]);

    // The foreign event's seat and the corrupt booking row are
    // untouched: this event's change writes only its own rows.
    const foreign = (await listSeats(eventB.id)).find((s) => s.id === foreignSeat.id)!;
    expect(foreign.status).toBe("BOOKED");
    expect(foreign.bookedByGuestId).toBe(guest.id);
    const corruptRows = await db
      .prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ? AND seat_id = ?`)
      .get(guest.id, foreignSeat.id) as { n: number };
    expect(corruptRows.n).toBe(1);
  });

  it("changing into an own-event seat that names a foreign table refuses, keeping the old booking", async () => {
    const eventA = await makeEvent(`JoinB E ${uniq()}`);
    const eventB = await makeEvent(`JoinB F ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Mover", partySize: 1 }]);
    await confirm(guest.id);
    const seatsA = await listSeats(eventA.id);
    const legitSeat = seatsA[0];
    const target = seatsA.find((s) => s.tableId !== legitSeat.tableId)!;
    await insertBooking(guest.id, legitSeat.id, eventA.id);
    await bookSeat(legitSeat.id, guest.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db.prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`).run(foreignSeat.tableId);
    await withFkOff(async () => {
      await db.prepare(`UPDATE seats SET table_id = ? WHERE id = ?`).run(foreignSeat.tableId, target.id);
    });

    await expect(changeSeatAndMeal(guest.id, [target.id], "Meat dish")).rejects.toThrowError(
      /does not exist/,
    );
    const kept = (await listSeats(eventA.id)).find((s) => s.id === legitSeat.id)!;
    expect(kept.status).toBe("BOOKED");
    expect(kept.bookedByGuestId).toBe(guest.id);
  });
});

describe("booking-suggest tenant scope (lane B)", () => {
  it("a foreign seat booked_by this guest does not exclude them from suggestions", async () => {
    const eventA = await makeEvent(`JoinB G ${uniq()}`);
    const eventB = await makeEvent(`JoinB H ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Unseated Here", partySize: 1 }]);
    const foreignSeat = (await listSeats(eventB.id))[0];
    await withFkOff(async () => {
      await bookSeat(foreignSeat.id, guest.id);
    });

    const suggestions = await suggestSeating(eventA.id);
    expect(suggestions.find((s) => s.guestId === guest.id)).toBeDefined();
  });

  it("takeFreeSeats: a corrupt foreign FREE seat on this table contributes no seat label", async () => {
    const eventA = await makeEvent(`JoinB I ${uniq()}`);
    const eventB = await makeEvent(`JoinB J ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Pair", partySize: 2 }]);
    const [{ table, seats }] = await roundTables(eventA.id, 2);
    const db = await getDb();
    await db.prepare(`UPDATE seats SET status = 'BOOKED' WHERE event_id = ?`).run(eventA.id);
    const legitFree = seats.slice(0, 2);
    for (const s of legitFree) {
      await db.prepare(`UPDATE seats SET status = 'FREE' WHERE id = ?`).run(s.id);
    }
    const foreignSeat = (await listSeats(eventB.id))[0];
    await withFkOff(async () => {
      // Foreign seat pointing at this table, label sorting first.
      await db
        .prepare(`UPDATE seats SET table_id = ?, status = 'FREE', label = '0' WHERE id = ?`)
        .run(table.id, foreignSeat.id);
    });

    const mine = (await suggestSeating(eventA.id)).find((s) => s.guestId === guest.id);
    expect(mine).toBeDefined();
    expect(mine!.tableLabel).toBe(table.label);
    expect(mine!.seatLabels).toEqual(legitFree.map((s) => s.label));
  });

  it("tables aggregate: corrupt foreign FREE seats do not inflate a table's free count into best-fit", async () => {
    const eventA = await makeEvent(`JoinB K ${uniq()}`);
    const eventB = await makeEvent(`JoinB L ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Pair", partySize: 2 }]);
    const [scarce, roomy] = await roundTables(eventA.id, 4);
    const db = await getDb();
    await db.prepare(`UPDATE seats SET status = 'BOOKED' WHERE event_id = ?`).run(eventA.id);
    // Scarce table: 1 legit free seat. Roomy table: 4 legit free.
    await db.prepare(`UPDATE seats SET status = 'FREE' WHERE id = ?`).run(scarce.seats[0].id);
    const roomyFree = roomy.seats.slice(0, 4);
    for (const s of roomyFree) {
      await db.prepare(`UPDATE seats SET status = 'FREE' WHERE id = ?`).run(s.id);
    }
    // Two corrupt foreign FREE seats on the scarce table would make
    // it read as 3 free — best-fit for a pair over the roomy 4 —
    // while only 1 of those seats is really this event's.
    const foreignSeats = (await listSeats(eventB.id)).slice(0, 2);
    await withFkOff(async () => {
      for (const [i, fs] of foreignSeats.entries()) {
        await db
          .prepare(`UPDATE seats SET table_id = ?, status = 'FREE', label = ? WHERE id = ?`)
          .run(scarce.table.id, String(91 + i), fs.id);
      }
    });

    const mine = (await suggestSeating(eventA.id)).find((s) => s.guestId === guest.id);
    expect(mine).toBeDefined();
    expect(mine!.tableLabel).toBe(roomy.table.label);
    expect(mine!.seatLabels).toEqual(roomyFree.slice(0, 2).map((s) => s.label));
  });
});
