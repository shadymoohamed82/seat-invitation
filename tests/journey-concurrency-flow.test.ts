/**
 * Slice D — concurrency/pressure journeys (comprehensive round).
 *
 * The three races a real night actually produces, with numbers:
 *  1. Same seat, simultaneous holds: 20 guests tap one seat at
 *     once — exactly one wins, the rest are refused by name, the
 *     seat row has exactly one holder.
 *  2. Simultaneous door entry, same guest: 10 scans (different
 *     operation ids — two door devices + retries) — exactly one
 *     first entry, nine "already entered" with the SAME entry
 *     time, one ARRIVED guest, no double entry.
 *  3. General-link cap race: cap 5, 20 households register at
 *     once — exactly 5 seats admitted, 15 refused "full", the
 *     stored party-size sum never exceeds the cap. Party-size
 *     variant: cap 5, households of 2 — sum stays ≤ cap.
 *
 * Scratch SQLite DB (serialises writers; the Postgres row-lock
 * proof is the CI pg-race job — named, not re-claimed here).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { createEvent, updateEventSettings } from "@/features/events";
import { listSeats, holdSeat, confirmBooking } from "@/features/seating";
import { saveGuests, registerGeneralGuest, getGuestById } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { newOperationId } from "@/lib/tokens";

await useTempDb();

const SCAN_AT = "2027-03-12T19:02:00.000Z";

describe("concurrency journey 1: same seat, simultaneous holds", () => {
  let eventId: string;
  beforeEach(async () => {
    const event = await makeEvent(`Race ${Date.now()}-${Math.random()}`);
    eventId = event.id;
  });

  it("20 guests, one seat: exactly one hold wins", async () => {
    const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
    const guests = await saveGuests(
      eventId,
      Array.from({ length: 20 }, (_, i) => ({ name: `Racer ${i}`, partySize: 1 })),
    );
    const results = await Promise.allSettled(
      guests.map((g) => holdSeat(g.id, seat.id)),
    );
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected");
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(19);

    const db = await getDb();
    const row = await db.prepare(
      `SELECT status, held_by_guest_id FROM seats WHERE id = ?`,
    ).get(seat.id);
    expect(row?.status).toBe("HELD");
    const winner = guests[results.findIndex((r) => r.status === "fulfilled")];
    expect(row?.held_by_guest_id).toBe(winner.id);

    // The winner confirms; losers are untouched INVITED guests.
    await confirmBooking(winner.id, null, null);
    expect((await getGuestById(winner.id))?.status).toBe("CONFIRMED");
    for (const g of guests.filter((g) => g.id !== winner.id)) {
      expect((await getGuestById(g.id))?.status).toBe("INVITED");
    }
  });
});

describe("concurrency journey 2: simultaneous door entry, same guest", () => {
  it("10 scans at once: one first entry, nine already-entered, same time", async () => {
    const event = await makeEvent(`DoorRace ${Date.now()}-${Math.random()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Door Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, null, null);

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        checkIn({
          operationId: newOperationId(), code: guest.entryCode!,
          scannedAt: SCAN_AT, eventId: event.id,
        })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const firsts = results.filter((r) => r.ok && !r.alreadyEntered);
    const repeats = results.filter((r) => r.ok && r.alreadyEntered);
    expect(firsts).toHaveLength(1);
    expect(repeats).toHaveLength(9);
    const enteredAt = firsts[0].ok ? firsts[0].enteredAt : null;
    expect(enteredAt).toBeTruthy();
    for (const r of repeats) {
      if (r.ok) expect(r.enteredAt).toBe(enteredAt);
    }

    const db = await getDb();
    const arrived = await db.prepare(
      `SELECT COUNT(*) AS n FROM guests WHERE event_id = ? AND status = 'ARRIVED'`,
    ).get(event.id);
    expect(Number(arrived?.n)).toBe(1);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
  });
});

describe("concurrency journey 3: general-link cap race", () => {
  async function cappedEvent(cap: number) {
    const event = await createEvent({
      name: `Cap ${Date.now()}-${Math.random()}`,
      date: "2027-06-01T19:00:00",
      linkMode: "general",
    });
    await updateEventSettings(event.id, { seatCap: cap, generalOpen: true });
    return event.id;
  }

  it("cap 5, 20 households of 1 at once: exactly 5 admitted", async () => {
    const eventId = await cappedEvent(5);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        registerGeneralGuest(eventId, `Household ${i}`, { partySize: 1, attending: true })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    const refused = results.filter((r) => r.status === "rejected");
    expect(refused).toHaveLength(15);
    for (const r of refused) {
      if (r.status === "rejected") expect(String(r.reason)).toMatch(/full/i);
    }
    const db = await getDb();
    const used = await db.prepare(
      `SELECT COALESCE(SUM(party_size),0) AS n FROM guests
       WHERE event_id = ? AND status != 'DECLINED'`,
    ).get(eventId);
    expect(Number(used?.n)).toBe(5);
  });

  it("cap 5, households of 2: admitted sum never exceeds the cap", async () => {
    const eventId = await cappedEvent(5);
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        registerGeneralGuest(eventId, `Family ${i}`, { partySize: 2, attending: true })),
    );
    const admitted = results.filter((r) => r.status === "fulfilled").length;
    expect(admitted).toBe(2); // 2+2=4; a third household (6) breaks the cap
    const db = await getDb();
    const used = await db.prepare(
      `SELECT COALESCE(SUM(party_size),0) AS n FROM guests
       WHERE event_id = ? AND status != 'DECLINED'`,
    ).get(eventId);
    expect(Number(used?.n)).toBeLessThanOrEqual(5);
    expect(Number(used?.n)).toBe(4);
  });

  it("a declining household is never refused by a full hall", async () => {
    const eventId = await cappedEvent(1);
    await registerGeneralGuest(eventId, "First In", { partySize: 1, attending: true });
    const declined = await registerGeneralGuest(eventId, "Cant Make It", {
      partySize: 4, attending: false,
    });
    expect(declined.status).toBe("DECLINED");
  });
});
