/**
 * Lane B — bookings joins in listGuests / buildGuestCsv /
 * host-calm loadCalmGuests: tenant-scoped JOINs, same class as
 * the link-resends and seat-pick fixes. Composite FKs (010/011)
 * refuse cross-event rows on a migrated database, but a corrupt
 * or pre-composite-FK legacy row must still never surface another
 * event's table label / display name to this event's host, in the
 * guest list, the CSV export, or the print pack. The guest row
 * itself stays listed (seats fall back to none, so the host can
 * reassign); legitimate same-event seats resolve exactly as
 * before. No LIMIT on these reads by design: they are complete
 * host lists (dashboard / export / print), where a silent cap
 * would drop guests — bounded by the one event instead.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { listSeats } from "@/features/seating";
import { buildGuestCsv, listGuests, saveGuests } from "@/features/guests";
import { recordPrintRun } from "@/features/host-calm";

await useTempDb();

const uniq = () => `${Date.now()}-${Math.random()}`;

async function insertBooking(
  guestId: string,
  seatId: string,
  eventId: string,
) {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO bookings (id, guest_id, seat_id, meal, created_at, event_id)
       VALUES (?, ?, ?, NULL, ?, ?)`,
    )
    .run(`bk-${uniq()}`, guestId, seatId, new Date().toISOString(), eventId);
}

/** Run fn with FK enforcement off — planting the corrupt legacy
 *  row the composite FKs would refuse today. */
async function withFkOff(fn: () => Promise<void>) {
  const db = await getDb();
  await db.prepare("PRAGMA foreign_keys = OFF").run();
  try {
    await fn();
  } finally {
    await db.prepare("PRAGMA foreign_keys = ON").run();
  }
}

describe("bookings join tenant scoping (guests / csv / host-calm)", () => {
  it("a seat pointing at a foreign table surfaces no foreign label anywhere", async () => {
    const eventA = await makeEvent(`JoinScope A ${uniq()}`);
    const eventB = await makeEvent(`JoinScope B ${uniq()}`);
    const [guestA] = await saveGuests(eventA.id, [
      { name: "Local Guest", partySize: 1 },
    ]);
    const seatA = (await listSeats(eventA.id))[0];
    await confirm(guestA.id);
    const foreignSeat = (await listSeats(eventB.id))[0];
    const db = await getDb();
    await db
      .prepare(
        `UPDATE tables SET label = 'ForeignTableLabel',
           display_name = 'Foreign Display Name' WHERE id = ?`,
      )
      .run(foreignSeat.tableId);
    // Corrupt legacy shape: event A's seat naming event B's table,
    // booked for event A's own guest.
    await withFkOff(async () => {
      await db
        .prepare(`UPDATE seats SET table_id = ? WHERE id = ?`)
        .run(foreignSeat.tableId, seatA.id);
      await insertBooking(guestA.id, seatA.id, eventA.id);
    });

    const listed = await listGuests(eventA.id);
    const mine = listed.find((g) => g.id === guestA.id);
    expect(mine).toBeDefined();
    expect(mine!.seats).toEqual([]);
    expect(JSON.stringify(listed)).not.toContain("ForeignTableLabel");
    expect(JSON.stringify(listed)).not.toContain("Foreign Display Name");

    const csv = await buildGuestCsv(eventA.id);
    expect(csv).toContain("Local Guest");
    expect(csv).not.toContain("ForeignTableLabel");

    const print = await recordPrintRun(eventA.id);
    expect(JSON.stringify(print.snapshot)).not.toContain("ForeignTableLabel");
    expect(JSON.stringify(print.snapshot)).not.toContain(
      "Foreign Display Name",
    );
  });

  it("a foreign guest booked into this event's seat never surfaces here", async () => {
    const eventA = await makeEvent(`JoinScope C ${uniq()}`);
    const eventB = await makeEvent(`JoinScope D ${uniq()}`);
    const [foreignGuest] = await saveGuests(eventB.id, [
      { name: "Foreign Secret Name", partySize: 2 },
    ]);
    const seatA = (await listSeats(eventA.id))[0];
    await confirm(foreignGuest.id);
    await withFkOff(async () => {
      await insertBooking(foreignGuest.id, seatA.id, eventA.id);
    });

    const listedA = await listGuests(eventA.id);
    expect(JSON.stringify(listedA)).not.toContain("Foreign Secret Name");
    expect(await buildGuestCsv(eventA.id)).not.toContain(
      "Foreign Secret Name",
    );
    const print = await recordPrintRun(eventA.id);
    expect(JSON.stringify(print.snapshot)).not.toContain(
      "Foreign Secret Name",
    );
    // And the foreign guest's own event does not claim this seat.
    const listedB = await listGuests(eventB.id);
    const foreign = listedB.find((g) => g.id === foreignGuest.id);
    expect(foreign!.seats).toEqual([]);
  });

  it("a legitimate same-event booking still resolves in all three reads", async () => {
    const event = await makeEvent(`JoinScope Legit ${uniq()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Seated Guest", partySize: 1 },
    ]);
    const seat = (await listSeats(event.id))[0];
    await confirm(guest.id);
    await insertBooking(guest.id, seat.id, event.id);

    const listed = await listGuests(event.id);
    const mine = listed.find((g) => g.id === guest.id);
    expect(mine!.seats).toHaveLength(1);
    expect(mine!.seats[0].seatLabel).toBe(seat.label);
    expect(mine!.seats[0].tableLabel).not.toBe("");

    const csv = await buildGuestCsv(event.id);
    expect(csv).toContain("Seated Guest");
    expect(csv).toContain(mine!.seats[0].tableLabel);

    const print = await recordPrintRun(event.id);
    expect(JSON.stringify(print.snapshot)).toContain("Seated Guest");
    expect(JSON.stringify(print.snapshot)).toContain(
      mine!.seats[0].tableLabel,
    );
  });
});

/** Print-pack cards are CONFIRMED/ARRIVED only (place-cards.ts):
 *  confirm so the host-calm assertions exercise a real card. */
async function confirm(guestId: string) {
  const db = await getDb();
  await db
    .prepare(`UPDATE guests SET status = 'CONFIRMED' WHERE id = ?`)
    .run(guestId);
}
