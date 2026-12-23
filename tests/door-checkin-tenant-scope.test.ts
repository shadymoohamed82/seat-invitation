/**
 * Lane A — unscoped joins / cross-tenant oracles in the door and
 * check-in paths (still-outside, checkin, sections), same class as
 * seat-pick-tenant-scope (Inventory31/32) and the Inventory33 hold
 * oracle: every JOIN bound to the request's event, a foreign or
 * corrupt (pre-composite-FK) row reads as the neutral placeholder
 * (null labels, no VIP crown, unassigned hall), and an error never
 * distinguishes "exists in another event" from "does not exist".
 *
 * Legitimate same-event rows must resolve exactly as before —
 * every leak case below carries its positive control.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent, doorCredHeaders } from "./setup";
import { getDb } from "@/lib/db";
import { saveGuests } from "@/features/guests";
import { checkIn, stillOutside } from "@/features/checkin";
import { listSeats } from "@/features/seating";
import {
  assignGuestSection,
  assignTableSection,
  updateEventSettings,
} from "@/features/events";
import { validateHallSections } from "@/lib/shared/hall-sections";
import { GET as doorGuestsRoute } from "@/app/api/checkin/guests/route";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;
const SCAN_AT = "2027-03-12T19:02:00.000Z";

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "", noteAr: "" },
] as const;

/** Run a write the composite FKs would refuse: a corrupt legacy row. */
async function corrupt(write: () => Promise<unknown>): Promise<void> {
  const db = await getDb();
  await db.prepare("PRAGMA foreign_keys = OFF").run();
  try {
    await write();
  } finally {
    await db.prepare("PRAGMA foreign_keys = ON").run();
  }
}

async function insertBooking(guestId: string, seatId: string): Promise<void> {
  const db = await getDb();
  await corrupt(() =>
    db
      .prepare(
        `INSERT INTO bookings (id, guest_id, seat_id, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(`bk-${uniq()}`, guestId, seatId, new Date().toISOString()),
  );
}

async function setGuest(guestId: string, sql: string, ...params: unknown[]) {
  await (await getDb())
    .prepare(`UPDATE guests SET ${sql} WHERE id = ?`)
    .run(...params, guestId);
}

/** Event B whose first table/seat carry unmistakable foreign labels. */
async function foreignEvent() {
  const b = await makeEvent(`DoorScope B ${uniq()}`);
  const seat = (await listSeats(b.id))[0]!;
  const db = await getDb();
  await db.prepare(`UPDATE seats SET label = 'ForeignSeatLabel' WHERE id = ?`).run(seat.id);
  await db
    .prepare(`UPDATE tables SET label = 'ForeignTableLabel', vip = 1 WHERE id = ?`)
    .run(seat.tableId);
  return { event: b, seat };
}

describe("still-outside + door guest lookup: foreign seat/table rows read as neutral", () => {
  it("corrupt bookings never surface foreign labels or a foreign VIP crown", async () => {
    const a = await makeEvent(`DoorScope A ${uniq()}`);
    const { seat: foreignSeat } = await foreignEvent();
    const [guestForeignSeat, guestForeignTable] = await saveGuests(a.id, [
      { name: "Guest Foreign Seat", partySize: 1 },
      { name: "Guest Foreign Table", partySize: 1 },
    ]);
    // Corrupt row 1: A's guest booked onto B's seat outright.
    await insertBooking(guestForeignSeat!.id, foreignSeat.id);
    // Corrupt row 2: A's own seat repointed at B's VIP table.
    const ownSeat = (await listSeats(a.id))[0]!;
    await corrupt(() =>
      getDb().then((db) =>
        db.prepare(`UPDATE seats SET table_id = ? WHERE id = ?`).run(foreignSeat.tableId, ownSeat.id),
      ),
    );
    await insertBooking(guestForeignTable!.id, ownSeat.id);

    const outside = await stillOutside(a.id);
    const row1 = outside.stillOutside.find((g) => g.guestId === guestForeignSeat!.id)!;
    expect(row1.tableLabel).toBeNull();
    expect(row1.seatLabel).toBeNull();
    expect(row1.vip).toBe(false);
    const row2 = outside.stillOutside.find((g) => g.guestId === guestForeignTable!.id)!;
    // The seat itself is A's — its own label still resolves; only
    // the foreign table (label + VIP crown) reads as absent.
    expect(row2.seatLabel).toBe(ownSeat.label);
    expect(row2.tableLabel).toBeNull();
    expect(row2.vip).toBe(false);
    expect(JSON.stringify(outside)).not.toContain("ForeignSeatLabel");
    expect(JSON.stringify(outside)).not.toContain("ForeignTableLabel");

    // The door guest lookup's VIP query has the same join shape.
    const res = await doorGuestsRoute(
      new NextRequest(`http://localhost/api/checkin/guests?event=${a.id}`, {
        headers: doorCredHeaders(a.id),
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      guests: { guestId: string; vip: boolean }[];
    };
    expect(data.guests.find((g) => g.guestId === guestForeignTable!.id)?.vip).toBe(false);
    expect(data.guests.find((g) => g.guestId === guestForeignSeat!.id)?.vip).toBe(false);
  });

  it("positive control: own seat at an own VIP table still resolves labels + crown", async () => {
    const a = await makeEvent(`DoorScope Legit ${uniq()}`);
    const [guest] = await saveGuests(a.id, [{ name: "Local Guest", partySize: 1 }]);
    const seat = (await listSeats(a.id))[0]!;
    const db = await getDb();
    await db.prepare(`UPDATE tables SET label = 'OwnTable', vip = 1 WHERE id = ?`).run(seat.tableId);
    await insertBooking(guest!.id, seat.id);

    const outside = await stillOutside(a.id);
    const row = outside.stillOutside.find((g) => g.guestId === guest!.id)!;
    expect(row.tableLabel).toBe("OwnTable");
    expect(row.seatLabel).toBe(seat.label);
    expect(row.vip).toBe(true);
  });
});

describe("check-in: seat labels and the booked gate are event-bound", () => {
  it("a corrupt foreign booking gives null labels, never the foreign table/seat", async () => {
    const a = await makeEvent(`DoorScope Scan A ${uniq()}`);
    const { seat: foreignSeat } = await foreignEvent();
    const [guest] = await saveGuests(a.id, [{ name: "Scan Guest", partySize: 1 }]);
    await setGuest(guest!.id, `status = 'CONFIRMED'`);
    await insertBooking(guest!.id, foreignSeat.id);

    const result = await checkIn({
      operationId: `op-${uniq()}`,
      code: guest!.entryCode!,
      scannedAt: SCAN_AT,
      eventId: a.id,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tableLabel).toBeNull();
      expect(result.seatLabel).toBeNull();
    }
  });

  it("a foreign booking alone does not satisfy the confirmed-booking gate", async () => {
    const a = await makeEvent(`DoorScope Gate A ${uniq()}`);
    const { seat: foreignSeat } = await foreignEvent();
    // INVITED (never confirmed) at a seated event: only a booking
    // in THIS event may let them in (host-booked VIP exception).
    const [guest] = await saveGuests(a.id, [{ name: "Unconfirmed Guest", partySize: 1 }]);
    await insertBooking(guest!.id, foreignSeat.id);

    const result = await checkIn({
      operationId: `op-${uniq()}`,
      code: guest!.entryCode!,
      scannedAt: SCAN_AT,
      eventId: a.id,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_CONFIRMED");
  });

  it("positive control: own booking still admits with own labels", async () => {
    const a = await makeEvent(`DoorScope Scan Legit ${uniq()}`);
    const [guest] = await saveGuests(a.id, [{ name: "Own Scan Guest", partySize: 1 }]);
    await setGuest(guest!.id, `status = 'CONFIRMED'`);
    const seat = (await listSeats(a.id))[0]!;
    const db = await getDb();
    await db.prepare(`UPDATE tables SET label = 'OwnTable' WHERE id = ?`).run(seat.tableId);
    await db.prepare(`UPDATE seats SET label = 'OwnSeat' WHERE id = ?`).run(seat.id);
    await insertBooking(guest!.id, seat.id);

    const result = await checkIn({
      operationId: `op-${uniq()}`,
      code: guest!.entryCode!,
      scannedAt: SCAN_AT,
      eventId: a.id,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tableLabel).toBe("OwnTable");
      expect(result.seatLabel).toBe("OwnSeat");
    }
  });
});

describe("check-in replay: a foreign operation id is not an oracle", () => {
  it("scoped probe of another event's scan/walk-in id answers like a fresh unknown code", async () => {
    const a = await makeEvent(`DoorScope Replay A ${uniq()}`);
    const b = await makeEvent(`DoorScope Replay B ${uniq()}`);
    const [guestA] = await saveGuests(a.id, [{ name: "Replay A Guest", partySize: 1 }]);
    const [guestB, walkerB] = await saveGuests(b.id, [
      { name: "Replay B Guest", partySize: 1 },
      { name: "Walker B Guest", partySize: 1 },
    ]);
    await setGuest(guestA!.id, `status = 'CONFIRMED'`);
    await setGuest(guestB!.id, `status = 'CONFIRMED'`);

    const scanOp = `op-${uniq()}`;
    const first = await checkIn({
      operationId: scanOp, code: guestB!.entryCode!, scannedAt: SCAN_AT, eventId: b.id,
    });
    expect(first.ok).toBe(true);
    const walkOp = `op-${uniq()}`;
    await setGuest(walkerB!.id, `walkin_operation_id = ?`, walkOp);

    // Fresh operation id + B's code at A's door: unknown code.
    const fresh = await checkIn({
      operationId: `op-${uniq()}`, code: guestB!.entryCode!, scannedAt: SCAN_AT, eventId: a.id,
    });
    expect(fresh.ok).toBe(false);
    if (!fresh.ok) expect(fresh.error).toBe("NOT_FOUND");

    // B's already-used scan id + B's code at A's door must answer
    // exactly the same — CONFLICT would confirm the id+code pair
    // landed in another event.
    const probedScan = await checkIn({
      operationId: scanOp, code: guestB!.entryCode!, scannedAt: SCAN_AT, eventId: a.id,
    });
    expect(probedScan).toEqual(fresh);
    // Same for an unknown code carrying B's used id, and for B's
    // walk-in id carrying B's code.
    const probedUnknown = await checkIn({
      operationId: scanOp, code: "NOPE00", scannedAt: SCAN_AT, eventId: a.id,
    });
    expect(probedUnknown).toEqual(fresh);
    const probedWalkin = await checkIn({
      operationId: walkOp, code: walkerB!.entryCode!, scannedAt: SCAN_AT, eventId: a.id,
    });
    expect(probedWalkin).toEqual(fresh);

    // Positive controls: B's own replay still returns the original
    // entry, and reusing B's id for A's OWN guest still conflicts
    // (operation ids are one global namespace — the insert would
    // collide, so CONFLICT is the only honest answer there).
    const replay = await checkIn({
      operationId: scanOp, code: guestB!.entryCode!, scannedAt: SCAN_AT, eventId: b.id,
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) expect(replay.alreadyEntered).toBe(true);
    const ownReuse = await checkIn({
      operationId: scanOp, code: guestA!.entryCode!, scannedAt: SCAN_AT, eventId: a.id,
    });
    expect(ownReuse.ok).toBe(false);
    if (!ownReuse.ok) expect(ownReuse.error).toBe("CONFLICT");
  });
});

describe("sections: stray-seat release never reads another event's rows", () => {
  async function separatedEvent(name: string) {
    const event = await makeEvent(name);
    await updateEventSettings(event.id, {
      hallSections: validateHallSections(SECTIONS),
    });
    return event;
  }

  it("moving a table releases a seat booked to a foreign guest, keeps an own-hall guest", async () => {
    const a = await separatedEvent(`DoorScope Sections A ${uniq()}`);
    const b = await makeEvent(`DoorScope Sections B ${uniq()}`);
    const [foreignGuest] = await saveGuests(b.id, [{ name: "Foreign Hall Guest", partySize: 1 }]);
    // The foreign guest's hall happens to match the table's new
    // hall — that fact about event B must not keep them seated in A.
    await setGuest(foreignGuest!.id, `section_id = 'women'`);
    const [ownGuest] = await saveGuests(a.id, [{ name: "Own Hall Guest", partySize: 1 }]);
    await setGuest(ownGuest!.id, `section_id = 'women'`);

    const seats = await listSeats(a.id);
    const foreignSeat = seats[0]!;
    const ownSeat = seats.find((s) => s.tableId === foreignSeat.tableId && s.id !== foreignSeat.id)!;
    const db = await getDb();
    for (const [seat, guestId] of [
      [foreignSeat, foreignGuest!.id],
      [ownSeat, ownGuest!.id],
    ] as const) {
      await corrupt(() =>
        db
          .prepare(`UPDATE seats SET status = 'BOOKED', booked_by_guest_id = ? WHERE id = ?`)
          .run(guestId, seat.id),
      );
      await insertBooking(guestId, seat.id);
    }

    await assignTableSection(a.id, foreignSeat.tableId, "women");

    const after = await listSeats(a.id);
    const released = after.find((s) => s.id === foreignSeat.id)!;
    expect(released.status).toBe("FREE");
    expect(released.bookedByGuestId ?? null).toBeNull();
    const kept = after.find((s) => s.id === ownSeat.id)!;
    expect(kept.status).toBe("BOOKED");
    expect(kept.bookedByGuestId).toBe(ownGuest!.id);
  });

  it("moving a guest releases their seat at a foreign table, keeps their own-hall seat", async () => {
    const a = await separatedEvent(`DoorScope Sections Move A ${uniq()}`);
    const { seat: foreignSeat } = await foreignEvent();
    const db = await getDb();
    // B's table sits in the women's hall — the hall A's guest is
    // moving TO. Reading it would keep the corrupt seat held.
    await db.prepare(`UPDATE tables SET section_id = 'women' WHERE id = ?`).run(foreignSeat.tableId);

    const [corruptGuest, ownGuest] = await saveGuests(a.id, [
      { name: "Corrupt Table Guest", partySize: 1 },
      { name: "Own Table Guest", partySize: 1 },
    ]);
    const seats = await listSeats(a.id);
    const corruptSeat = seats[0]!;
    await corrupt(() =>
      db.prepare(`UPDATE seats SET table_id = ? WHERE id = ?`).run(foreignSeat.tableId, corruptSeat.id),
    );
    const ownSeat = seats[1]!;
    await db.prepare(`UPDATE tables SET section_id = 'women' WHERE id = ?`).run(ownSeat.tableId);
    const expiry = new Date(Date.now() + 600_000).toISOString();
    for (const [seat, guestId] of [
      [corruptSeat, corruptGuest!.id],
      [ownSeat, ownGuest!.id],
    ] as const) {
      await db
        .prepare(
          `UPDATE seats SET status = 'HELD', held_by_guest_id = ?, hold_expires_at = ? WHERE id = ?`,
        )
        .run(guestId, expiry, seat.id);
    }

    await assignGuestSection(a.id, corruptGuest!.id, "women");
    await assignGuestSection(a.id, ownGuest!.id, "women");

    const after = await listSeats(a.id);
    const released = after.find((s) => s.id === corruptSeat.id)!;
    expect(released.status).toBe("FREE");
    expect(released.heldByGuestId ?? null).toBeNull();
    const kept = after.find((s) => s.id === ownSeat.id)!;
    expect(kept.status).toBe("HELD");
    expect(kept.heldByGuestId).toBe(ownGuest!.id);
  });
});
