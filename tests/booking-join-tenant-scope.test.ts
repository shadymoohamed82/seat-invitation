/**
 * Lane E — one-sided booking joins: layout-edit bookedFacts,
 * seating-engine snapshotBookings (+ its identical booking-count
 * siblings), booking-suggest seatedGroups, hall-reads listSeats,
 * stats countMeals (+ countSeatsByStatus / findShortfalls).
 * Composite FKs (010/011) refuse cross-event rows today, but a
 * corrupt or pre-composite-FK legacy row must still never surface
 * another event's guest name, table label, meal or counts in this
 * event — same class as the seatLabels / guests / CSV fixes.
 * Legitimate same-event bookings resolve exactly as before.
 * bookings.event_id is never named by the fixed queries (it does
 * not exist on pre-010 schemas); guests/seats/tables event_id do.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  isVenueLayoutLocked,
  listSeats,
  listTables,
  previewVenueLayout,
  setEventSeating,
  snapshotBookings,
  suggestSeating,
} from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { eventStats, mealBookingCounts } from "@/features/events";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

async function insertBooking(
  guestId: string,
  seatId: string,
  eventId: string,
  meal: string | null = null,
) {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(`bk-${uniq()}`, guestId, seatId, meal, new Date().toISOString(), eventId);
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
  await db
    .prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`)
    .run(guestId);
}

/** A non-VIP round table best-fit would not pick first: most seats,
 *  last label among those — so a suggestion landing there can only
 *  have come from the group's booked table. */
async function pickTargetTable(eventId: string) {
  const tables = (await listTables(eventId)).filter(
    (t) => !t.vip && t.kind === "round",
  );
  const seats = await listSeats(eventId);
  const count = new Map<string, number>();
  for (const s of seats) count.set(s.tableId, (count.get(s.tableId) ?? 0) + 1);
  return tables.sort(
    (a, b) =>
      (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0) ||
      b.label.localeCompare(a.label),
  )[0];
}

describe("one-sided booking joins (lane E)", () => {
  it("layout preview + snapshot: a foreign guest in this event's seat never surfaces", async () => {
    const eventA = await makeEvent(`JoinE A ${uniq()}`);
    const eventB = await makeEvent(`JoinE B ${uniq()}`);
    const [foreignGuest] = await saveGuests(eventB.id, [
      { name: "Foreign Secret Name", partySize: 1 },
    ]);
    const [localGuest] = await saveGuests(eventA.id, [
      { name: "Local Seated Guest", partySize: 1 },
    ]);
    const seatsA = await listSeats(eventA.id);
    await withFkOff(async () => {
      await insertBooking(foreignGuest.id, seatsA[0].id, eventA.id, "ForeignMeal");
    });
    await insertBooking(localGuest.id, seatsA[1].id, eventA.id, "LocalMeal");

    const preview = await previewVenueLayout(eventA.id, []);
    const previewJson = JSON.stringify(preview.consequences);
    expect(previewJson).not.toContain("Foreign Secret Name");
    expect(previewJson).not.toContain("ForeignMeal");
    expect(previewJson).toContain("Local Seated Guest");

    const snapshot = await snapshotBookings(await getDb(), eventA.id);
    const snapshotJson = JSON.stringify(snapshot);
    expect(snapshotJson).not.toContain("Foreign Secret Name");
    expect(snapshotJson).toContain("Local Seated Guest");
  });

  it("layout preview + snapshot + listSeats: a seat naming a foreign table surfaces no foreign label", async () => {
    const eventA = await makeEvent(`JoinE C ${uniq()}`);
    const eventB = await makeEvent(`JoinE D ${uniq()}`);
    const [localGuest] = await saveGuests(eventA.id, [
      { name: "Local Guest", partySize: 1 },
    ]);
    const seatA = (await listSeats(eventA.id))[0];
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db
      .prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`)
      .run(foreignSeat.tableId);
    await withFkOff(async () => {
      await db
        .prepare(`UPDATE seats SET table_id = ? WHERE id = ?`)
        .run(foreignSeat.tableId, seatA.id);
      await insertBooking(localGuest.id, seatA.id, eventA.id);
    });

    const preview = await previewVenueLayout(eventA.id, []);
    expect(JSON.stringify(preview)).not.toContain("ForeignTableLabel");
    const snapshot = await snapshotBookings(db, eventA.id);
    expect(JSON.stringify(snapshot)).not.toContain("ForeignTableLabel");

    const seats = await listSeats(eventA.id);
    expect(JSON.stringify(seats)).not.toContain("ForeignTableLabel");
    // The seat is this event's row and stays visible/countable;
    // only the foreign table's label/kind/position are blanked.
    const corrupt = seats.find((s) => s.id === seatA.id);
    expect(corrupt).toBeDefined();
    expect(corrupt!.tableLabel).toBe("");
    expect(seats.filter((s) => s.id !== seatA.id)[0].tableLabel).not.toBe("");
  });

  it("suggest: a corrupt booking on a foreign seat does not steer the group to that table label", async () => {
    const eventA = await makeEvent(`JoinE E ${uniq()}`);
    const eventB = await makeEvent(`JoinE F ${uniq()}`);
    const target = await pickTargetTable(eventA.id);
    const [seated, unseated] = await saveGuests(eventA.id, [
      { name: "Seated Fam", partySize: 1, group: "Fam" },
      { name: "Unseated Fam", partySize: 1, group: "Fam" },
    ]);
    await confirm(seated.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    // The foreign table carries the label of a real table here, so
    // an unbound join would steer the suggestion onto it.
    await db
      .prepare(`UPDATE tables SET label = ? WHERE id = ?`)
      .run(target.label, foreignSeat.tableId);
    await withFkOff(async () => {
      await insertBooking(seated.id, foreignSeat.id, eventA.id);
    });

    const suggestions = await suggestSeating(eventA.id);
    const mine = suggestions.find((s) => s.guestId === unseated.id);
    expect(mine).toBeDefined();
    expect(mine!.tableLabel).not.toBe(target.label);
  });

  it("suggest: a legitimate group booking still steers the group to its table", async () => {
    const event = await makeEvent(`JoinE G ${uniq()}`);
    const target = await pickTargetTable(event.id);
    const [seated, unseated] = await saveGuests(event.id, [
      { name: "Seated Fam", partySize: 1, group: "Fam" },
      { name: "Unseated Fam", partySize: 1, group: "Fam" },
    ]);
    await confirm(seated.id);
    const seat = (await listSeats(event.id)).find(
      (s) => s.tableId === target.id,
    )!;
    await insertBooking(seated.id, seat.id, event.id);

    const suggestions = await suggestSeating(event.id);
    const mine = suggestions.find((s) => s.guestId === unseated.id);
    expect(mine).toBeDefined();
    expect(mine!.tableLabel).toBe(target.label);
  });

  it("stats: a corrupt booking on a foreign seat counts no meal, no confirmed seat, and reads as shortfall", async () => {
    const eventA = await makeEvent(`JoinE H ${uniq()}`);
    const eventB = await makeEvent(`JoinE I ${uniq()}`);
    const [corruptGuest, localGuest] = await saveGuests(eventA.id, [
      { name: "Corrupt Seated", partySize: 1 },
      { name: "Local Seated", partySize: 1 },
    ]);
    await confirm(corruptGuest.id);
    await confirm(localGuest.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const seatA = (await listSeats(eventA.id))[0];
    await withFkOff(async () => {
      await insertBooking(corruptGuest.id, foreignSeat.id, eventA.id, "ForeignMeal");
    });
    await insertBooking(localGuest.id, seatA.id, eventA.id, "LocalMeal");

    expect(await mealBookingCounts(eventA.id)).toEqual({ LocalMeal: 1 });
    const stats = await eventStats(eventA.id);
    expect(stats.meals).toEqual({ LocalMeal: 1 });
    expect(stats.confirmed).toBe(1);
    expect(stats.shortfalls.map((s) => s.guestId)).toContain(corruptGuest.id);
    expect(stats.shortfalls.map((s) => s.guestId)).not.toContain(localGuest.id);
  });

  it("engine counts: a corrupt booking on a foreign seat neither locks the hall nor blocks seating off/on", async () => {
    const eventA = await makeEvent(`JoinE J ${uniq()}`);
    const eventB = await makeEvent(`JoinE K ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [
      { name: "Corrupt Seated", partySize: 1 },
    ]);
    await confirm(guest.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    await withFkOff(async () => {
      await insertBooking(guest.id, foreignSeat.id, eventA.id);
    });

    expect(await isVenueLayoutLocked(eventA.id)).toBe(false);
    const off = await setEventSeating(eventA.id, false);
    expect(off.changed).toBe(true);
    // Back on: the guest holds no seat in THIS event, so they are
    // sent back to picking like any confirmed-unseated guest.
    const on = await setEventSeating(eventA.id, true);
    expect(on.unseated.map((u) => u.guestId)).toContain(guest.id);
  });

  it("engine counts: a legitimate booking still locks the hall", async () => {
    const event = await makeEvent(`JoinE L ${uniq()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Local Seated", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0];
    await insertBooking(guest.id, seat.id, event.id);
    expect(await isVenueLayoutLocked(event.id)).toBe(true);
  });
});
