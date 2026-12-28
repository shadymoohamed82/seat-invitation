import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats, holdSeat, releaseHold, confirmBooking, assignSeatToGuest } from "@/features/seating";
import { saveGuests, getGuestById } from "@/features/guests";
import { getDb, withTransaction } from "@/lib/db";
import { newId } from "@/lib/tokens";

await useTempDb();

describe("REC-3B booking holds/confirmation atomicity", () => {
  let eventId: string;
  let guestA: string;
  let guestB: string;

  beforeEach(async () => {
    const event = await makeEvent(`Dinner ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [a, b] = await saveGuests(eventId, [
      { name: "Guest A", partySize: 2 },
      { name: "Guest B", partySize: 1 },
    ]);
    guestA = a.id;
    guestB = b.id;
  });

  async function freeSeats() {
    return (await listSeats(eventId)).filter((s) => s.status === "FREE");
  }

  it("DEFECT: partyComing smaller than seats actually held must not shrink party below booked seats", async () => {
    const seats = await freeSeats();
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    // Guest holds the full party of 2 but declares only 1 coming.
    // Either refuse, or book 2 with party_size still 2 — never book 2
    // while recording a party of 1.
    let booked = 0;
    try {
      const r = await confirmBooking(guestA, "Meat", null, { partyComing: 1 });
      booked = r.seats.length;
    } catch { /* refusal is acceptable */ }
    const guest = await getGuestById(guestA);
    if (booked > 0) {
      expect(booked).toBe(2);
      expect(guest?.partySize).toBe(2);
    } else {
      expect(guest?.partySize).toBe(2);
      expect(guest?.status).not.toBe("CONFIRMED");
    }
  });

  it("DEFECT: re-confirm with partyComing below already-booked seats must not shrink party", async () => {
    const seats = await freeSeats();
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    await confirmBooking(guestA, "Meat", null);
    try {
      await confirmBooking(guestA, "Meat", null, { partyComing: 1 });
    } catch { /* refusal acceptable */ }
    expect((await getGuestById(guestA))?.partySize).toBe(2);
  });

  it("DEFECT: concurrent holds by keep-apart guests at one table — exactly one wins", async () => {
    const seats = await freeSeats();
    const sameTable = seats.filter((s) => s.tableId === seats[0].tableId);
    expect(sameTable.length).toBeGreaterThanOrEqual(2);
    await (await getDb()).prepare(
      `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
    ).run(newId(), eventId, guestA, guestB);
    const results = await Promise.allSettled([
      holdSeat(guestA, sameTable[0].id),
      holdSeat(guestB, sameTable[1].id),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(1);
    const held = (await listSeats(eventId)).filter(
      (s) => s.tableId === seats[0].tableId && s.status === "HELD",
    );
    expect(held).toHaveLength(1);
  });

  it("DEFECT: hold expiring while confirm waits for the transaction must not confirm", async () => {
    const seats = await freeSeats();
    await holdSeat(guestB, seats[0].id);
    // Hold expires in 600ms; a blocker transaction holds the writer
    // queue for 1400ms, so confirm's transaction only runs after
    // expiry. Confirm must judge expiry at execution time, not at
    // request-arrival time.
    await (await getDb()).prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() + 600).toISOString(), seats[0].id);
    const blocker = withTransaction(async () => {
      await new Promise((r) => setTimeout(r, 1400));
    });
    // Let the blocker take the queue first.
    await new Promise((r) => setTimeout(r, 50));
    const confirm = confirmBooking(guestB, "Meat", null);
    await blocker;
    await expect(confirm).rejects.toThrowError(/expired|taken/i);
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).not.toBe("BOOKED");
  }, 15000);

  it("characterisation: duplicate concurrent confirm books once, both answer success", async () => {
    const seats = await freeSeats();
    await holdSeat(guestB, seats[0].id);
    const results = await Promise.allSettled([
      confirmBooking(guestB, "Meat", null),
      confirmBooking(guestB, "Meat", null),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const bookings = await (await getDb())
      .prepare(`SELECT COUNT(*) AS c FROM bookings WHERE seat_id = ?`)
      .get(seats[0].id) as { c: number };
    expect(bookings.c).toBe(1);
  });

  it("characterisation: one expired seat of a party rolls back the whole confirm", async () => {
    const seats = await freeSeats();
    await holdSeat(guestA, seats[0].id);
    await holdSeat(guestA, seats[1].id);
    await (await getDb()).prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seats[1].id);
    await expect(confirmBooking(guestA, "Meat", null))
      .rejects.toThrow();
    const after = await listSeats(eventId);
    expect(after.find((s) => s.id === seats[0].id)?.status).toBe("HELD");
    expect(after.find((s) => s.id === seats[1].id)?.status).toBe("HELD");
    expect((await getGuestById(guestA))?.status).not.toBe("CONFIRMED");
  });

  it("characterisation: cross-tenant seat id reads as unavailable, never held", async () => {
    const other = await makeEvent(`Other ${Date.now()}-${Math.random()}`);
    const otherSeat = (await listSeats(other.id))[0];
    const [otherGuest] = await saveGuests(other.id, [{ name: "Other G", partySize: 1 }]);
    await holdSeat(otherGuest.id, otherSeat.id);
    await expect(holdSeat(guestB, otherSeat.id)).rejects.toThrowError(/just taken/);
  });

  it("characterisation: hold on a host-assigned (VIP/booked) seat is refused", async () => {
    const seats = await freeSeats();
    await assignSeatToGuest(eventId, guestA, seats[0].id);
    await expect(holdSeat(guestB, seats[0].id)).rejects.toThrow();
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("BOOKED");
    expect(seat?.bookedByGuestId).toBe(guestA);
  });

  it("characterisation: releasing another guest's hold is a no-op", async () => {
    const seats = await freeSeats();
    await holdSeat(guestA, seats[0].id);
    await releaseHold(guestB, seats[0].id);
    const seat = (await listSeats(eventId)).find((s) => s.id === seats[0].id);
    expect(seat?.status).toBe("HELD");
    expect(seat?.heldByGuestId).toBe(guestA);
  });

  it("characterisation: expired hold confirm refused even with no sweep", async () => {
    const seats = await freeSeats();
    await holdSeat(guestB, seats[0].id);
    await (await getDb()).prepare(`UPDATE seats SET hold_expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 1000).toISOString(), seats[0].id);
    await expect(confirmBooking(guestB, "Meat", null)).rejects.toThrowError(/expired/);
  });
});
