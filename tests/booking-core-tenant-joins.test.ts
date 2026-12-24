/**
 * Inventory37 residual — one-sided tenant joins in booking-core /
 * booking-assign / booking-confirm (confirm + decline), the files
 * outside the earlier both-side join audits
 * (booking-join-tenant-scope, booking-joins-tenant-scope-2).
 * Composite FKs (010/011) refuse cross-event rows today, but a
 * corrupt or pre-composite-FK legacy row must still never leak a
 * foreign table/seat label, count toward this guest's party, or be
 * mutated (freed, booked, meal-written, status-flipped, deleted)
 * by another event's guest or host. bookings.event_id is nullable
 * legacy and is never named as scope; seats/tables/guests event_id
 * (000 baseline) carry it, bound on both sides.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  assignSeatToGuest,
  confirmBooking,
  declineInvitation,
  listSeats,
  swapGuestSeats,
  unassignSeat,
} from "@/features/seating";
import { saveGuests } from "@/features/guests";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;
const future = () => new Date(Date.now() + 5 * 60_000).toISOString();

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

async function setSeat(
  seatId: string,
  status: string,
  guestId: string | null,
) {
  const db = await getDb();
  await db
    .prepare(
      `UPDATE seats SET status = ?, booked_by_guest_id = ?, held_by_guest_id = ?, hold_expires_at = ?
       WHERE id = ?`,
    )
    .run(
      status,
      status === "BOOKED" ? guestId : null,
      status === "HELD" ? guestId : null,
      status === "HELD" ? future() : null,
      seatId,
    );
}

async function seatRow(seatId: string) {
  const db = await getDb();
  return (await db
    .prepare(
      `SELECT status, booked_by_guest_id, held_by_guest_id FROM seats WHERE id = ?`,
    )
    .get(seatId)) as {
    status: string;
    booked_by_guest_id: string | null;
    held_by_guest_id: string | null;
  };
}

async function guestStatus(guestId: string) {
  const db = await getDb();
  const r = (await db
    .prepare(`SELECT status FROM guests WHERE id = ?`)
    .get(guestId)) as { status: string };
  return r.status;
}

async function bookingMeal(guestId: string, seatId: string) {
  const db = await getDb();
  const r = (await db
    .prepare(`SELECT meal FROM bookings WHERE guest_id = ? AND seat_id = ?`)
    .get(guestId, seatId)) as { meal: string | null } | undefined;
  return r === undefined ? undefined : r.meal;
}

async function labelForeignTable(seat: { tableId: string }) {
  const db = await getDb();
  await db
    .prepare(`UPDATE tables SET label = 'ForeignTableLabel' WHERE id = ?`)
    .run(seat.tableId);
}

describe("confirmBooking tenant scope", () => {
  it("a corrupt hold on a foreign seat confirms nothing, leaks no label, mutates nothing", async () => {
    const eventA = await makeEvent(`CoreJoin A ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin B ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Holder", partySize: 1 }]);
    const foreignSeat = (await listSeats(eventB.id))[0];
    await labelForeignTable(foreignSeat);
    await withFkOff(async () => {
      await setSeat(foreignSeat.id, "HELD", guest.id);
    });

    const err = await confirmBooking(guest.id, "Meat dish", null).catch((e) => e);
    expect(String(err?.message ?? err)).toMatch(/hold expired/);
    expect(String(err?.message ?? err)).not.toContain("ForeignTableLabel");
    expect((await seatRow(foreignSeat.id)).status).toBe("HELD");
    expect((await seatRow(foreignSeat.id)).held_by_guest_id).toBe(guest.id);
    expect(await bookingMeal(guest.id, foreignSeat.id)).toBeUndefined();
    expect(await guestStatus(guest.id)).not.toBe("CONFIRMED");
  });

  it("an own held seat naming a foreign table confirms nothing and leaks no label", async () => {
    const eventA = await makeEvent(`CoreJoin C ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin D ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Holder", partySize: 1 }]);
    const seatA = (await listSeats(eventA.id))[0];
    const foreignSeat = (await listSeats(eventB.id))[0];
    await labelForeignTable(foreignSeat);
    const db = await getDb();
    await withFkOff(async () => {
      await db
        .prepare(`UPDATE seats SET table_id = ? WHERE id = ?`)
        .run(foreignSeat.tableId, seatA.id);
      await setSeat(seatA.id, "HELD", guest.id);
    });

    const err = await confirmBooking(guest.id, "Meat dish", null).catch((e) => e);
    expect(String(err?.message ?? err)).toMatch(/hold expired/);
    expect(String(err?.message ?? err)).not.toContain("ForeignTableLabel");
    expect((await seatRow(seatA.id)).status).toBe("HELD");
    expect(await bookingMeal(guest.id, seatA.id)).toBeUndefined();
  });

  it("a corrupt assigned foreign seat neither leaks its label nor takes the meal write", async () => {
    const eventA = await makeEvent(`CoreJoin E ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin F ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Assigned", partySize: 1 }]);
    const seatA = (await listSeats(eventA.id))[0];
    await setSeat(seatA.id, "BOOKED", guest.id);
    await insertBooking(guest.id, seatA.id, eventA.id, null);
    const foreignSeat = (await listSeats(eventB.id))[0];
    await labelForeignTable(foreignSeat);
    await withFkOff(async () => {
      await setSeat(foreignSeat.id, "BOOKED", guest.id);
      await insertBooking(guest.id, foreignSeat.id, eventA.id, "ForeignMeal");
    });

    const result = await confirmBooking(guest.id, "Meat dish", null);
    expect(result.seats).toEqual([
      { tableLabel: seatA.tableLabel, seatLabel: seatA.label },
    ]);
    expect(await bookingMeal(guest.id, seatA.id)).toBe("Meat dish");
    expect(await bookingMeal(guest.id, foreignSeat.id)).toBe("ForeignMeal");
    expect((await seatRow(foreignSeat.id)).booked_by_guest_id).toBe(guest.id);
  });

  it("a legitimate assigned seat still confirms with its labels", async () => {
    const event = await makeEvent(`CoreJoin G ${uniq()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Legit", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await assignSeatToGuest(event.id, guest.id, seat.id);
    const result = await confirmBooking(guest.id, "Meat dish", null);
    expect(result.seats).toEqual([
      { tableLabel: seat.tableLabel, seatLabel: seat.label },
    ]);
    expect(await guestStatus(guest.id)).toBe("CONFIRMED");
  });
});

describe("declineInvitation tenant scope", () => {
  it("declining frees only this event's rows; foreign seat/hold/booking are untouched", async () => {
    const eventA = await makeEvent(`CoreJoin H ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin I ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Decliner", partySize: 1 }]);
    const seatA = (await listSeats(eventA.id))[0];
    await setSeat(seatA.id, "BOOKED", guest.id);
    await insertBooking(guest.id, seatA.id, eventA.id);
    const foreignSeats = await listSeats(eventB.id);
    await withFkOff(async () => {
      await setSeat(foreignSeats[0].id, "BOOKED", guest.id);
      await insertBooking(guest.id, foreignSeats[0].id, eventA.id, "ForeignMeal");
      await setSeat(foreignSeats[1].id, "HELD", guest.id);
    });

    await declineInvitation(guest.id);

    expect(await guestStatus(guest.id)).toBe("DECLINED");
    expect((await seatRow(seatA.id)).status).toBe("FREE");
    expect(await bookingMeal(guest.id, seatA.id)).toBeUndefined();
    // The other event's rows are that event's to repair.
    expect((await seatRow(foreignSeats[0].id)).status).toBe("BOOKED");
    expect((await seatRow(foreignSeats[0].id)).booked_by_guest_id).toBe(guest.id);
    expect(await bookingMeal(guest.id, foreignSeats[0].id)).toBe("ForeignMeal");
    expect((await seatRow(foreignSeats[1].id)).status).toBe("HELD");
    expect((await seatRow(foreignSeats[1].id)).held_by_guest_id).toBe(guest.id);
  });
});

describe("assign / unassign / swap tenant scope", () => {
  it("assigning an own seat that names a foreign table refuses like a missing seat", async () => {
    const eventA = await makeEvent(`CoreJoin J ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin K ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Assignee", partySize: 1 }]);
    const seatA = (await listSeats(eventA.id))[0];
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await withFkOff(async () => {
      await db
        .prepare(`UPDATE seats SET table_id = ? WHERE id = ?`)
        .run(foreignSeat.tableId, seatA.id);
    });

    await expect(assignSeatToGuest(eventA.id, guest.id, seatA.id)).rejects.toThrowError(
      /not free/,
    );
    expect((await seatRow(seatA.id)).status).toBe("FREE");
    expect(await bookingMeal(guest.id, seatA.id)).toBeUndefined();
  });

  it("unassigning a seat corruptly booked by a foreign guest frees the seat, never flips their status", async () => {
    const eventA = await makeEvent(`CoreJoin L ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin M ${uniq()}`);
    const [foreignGuest] = await saveGuests(eventB.id, [
      { name: "Foreign Confirmed", partySize: 1 },
    ]);
    const db = await getDb();
    await db
      .prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`)
      .run(foreignGuest.id);
    const seatA = (await listSeats(eventA.id))[0];
    await withFkOff(async () => {
      await setSeat(seatA.id, "BOOKED", foreignGuest.id);
      await insertBooking(foreignGuest.id, seatA.id, eventA.id);
    });

    await unassignSeat(eventA.id, seatA.id);

    expect((await seatRow(seatA.id)).status).toBe("FREE");
    expect(await guestStatus(foreignGuest.id)).toBe("CONFIRMED");
  });

  it("unassigning the last own seat reverts to INVITED even with a corrupt foreign booked seat", async () => {
    const eventA = await makeEvent(`CoreJoin N ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin O ${uniq()}`);
    const [guest] = await saveGuests(eventA.id, [{ name: "Seated", partySize: 1 }]);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`).run(guest.id);
    const seatA = (await listSeats(eventA.id))[0];
    await setSeat(seatA.id, "BOOKED", guest.id);
    await insertBooking(guest.id, seatA.id, eventA.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    await withFkOff(async () => {
      await setSeat(foreignSeat.id, "BOOKED", guest.id);
    });

    await unassignSeat(eventA.id, seatA.id);

    expect(await guestStatus(guest.id)).toBe("INVITED");
    expect((await seatRow(foreignSeat.id)).status).toBe("BOOKED");
    expect((await seatRow(foreignSeat.id)).booked_by_guest_id).toBe(guest.id);
  });

  it("swap refuses when one guest's only seat names a foreign table; nothing moves", async () => {
    const eventA = await makeEvent(`CoreJoin P ${uniq()}`);
    const eventB = await makeEvent(`CoreJoin Q ${uniq()}`);
    const [guestA, guestB] = await saveGuests(eventA.id, [
      { name: "Corrupt Seated", partySize: 1 },
      { name: "Legit Seated", partySize: 1 },
    ]);
    const seatsA = await listSeats(eventA.id);
    const corruptSeat = seatsA[0];
    const legitSeat = seatsA.find((s) => s.tableId !== corruptSeat.tableId)!;
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await setSeat(legitSeat.id, "BOOKED", guestB.id);
    await insertBooking(guestB.id, legitSeat.id, eventA.id);
    await withFkOff(async () => {
      await db
        .prepare(`UPDATE seats SET table_id = ? WHERE id = ?`)
        .run(foreignSeat.tableId, corruptSeat.id);
      await setSeat(corruptSeat.id, "BOOKED", guestA.id);
      await insertBooking(guestA.id, corruptSeat.id, eventA.id);
    });

    await expect(swapGuestSeats(eventA.id, guestA.id, guestB.id)).rejects.toThrowError(
      /same number of booked seats/,
    );
    expect((await seatRow(corruptSeat.id)).booked_by_guest_id).toBe(guestA.id);
    expect((await seatRow(legitSeat.id)).booked_by_guest_id).toBe(guestB.id);
  });

  it("a legitimate swap still exchanges both seats and bookings", async () => {
    const event = await makeEvent(`CoreJoin R ${uniq()}`);
    const [guestA, guestB] = await saveGuests(event.id, [
      { name: "Swap A", partySize: 1 },
      { name: "Swap B", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    const seatA = seats[0];
    const seatB = seats.find((s) => s.tableId !== seatA.tableId)!;
    await assignSeatToGuest(event.id, guestA.id, seatA.id);
    await assignSeatToGuest(event.id, guestB.id, seatB.id);

    await swapGuestSeats(event.id, guestA.id, guestB.id);

    expect((await seatRow(seatA.id)).booked_by_guest_id).toBe(guestB.id);
    expect((await seatRow(seatB.id)).booked_by_guest_id).toBe(guestA.id);
    expect(await bookingMeal(guestB.id, seatA.id)).toBeNull();
    expect(await bookingMeal(guestA.id, seatB.id)).toBeNull();
  });
});
