/**
 * Hall-layout repair tests — the v1.1 migration.
 *
 * Shady's laptop already has an event whose tables carry v1's broken
 * coordinates. A code-only fix cannot repair it, so the first database
 * open after the update re-applies the corrected layout (see
 * repairLegacyHallLayouts in src/lib/db.ts). These tests prove the repair
 * does exactly that — and nothing else:
 * - v1 coordinates are detected and replaced with the new layout;
 * - a guest who already booked keeps their exact seat (bookings are
 *   attached to table ids, only the x/y move);
 * - a second run changes nothing (idempotent);
 * - an event with a custom layout is never touched.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb, repairLegacyHallLayouts, rows } from "@/lib/db";
import { DEMO_LAYOUT, LEGACY_DEMO_LAYOUT, isLegacyLayout } from "@/features/seating";
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";

await useTempDb();

async function setTableCoords(eventId: string, layout: typeof DEMO_LAYOUT): Promise<void> {
  const db = await getDb();
  const update = db.prepare(
    "UPDATE tables SET x = ?, y = ? WHERE event_id = ? AND label = ?",
  );
  for (const spec of layout) update.run(spec.x, spec.y, eventId, spec.label);
}

describe("legacy hall layout repair", () => {
  let eventId: string;
  let bookedSeatId: string;

  beforeEach(async () => {
    const event = await makeEvent(`Repair test ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    // A guest who already booked a seat BEFORE the repair.
    const [guest] = await saveGuests(eventId, [{ name: "Early Guest", partySize: 1 }]);
    const seat = (await listSeats(eventId)).find((s) => s.tableLabel === "T-03")!;
    bookedSeatId = seat.id;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    // Now rewind the event's tables to the v1 coordinates, as if this
    // database had been created by v1.
    await setTableCoords(eventId, LEGACY_DEMO_LAYOUT);
  });

  it("repairs v1 coordinates to the new layout and keeps the booking", async () => {
    const repaired = await repairLegacyHallLayouts({ demoLayout: DEMO_LAYOUT, isLegacyLayout });
    expect(repaired).toContain(eventId);

    const tables = await listTablesWithSeats(eventId);
    for (const spec of DEMO_LAYOUT) {
      const table = tables.find((t) => t.label === spec.label)!;
      expect(table.x).toBe(spec.x);
      expect(table.y).toBe(spec.y);
    }

    // The booking survived: same seat id, same table, same guest.
    const seats = await listSeats(eventId);
    const booked = seats.find((s) => s.id === bookedSeatId)!;
    expect(booked.status).toBe("BOOKED");
    expect(booked.tableLabel).toBe("T-03");
    const booking = rows<{ seat_id: string }>(
      await (await getDb()).prepare("SELECT seat_id FROM bookings").all(),
    );
    expect(booking.map((b) => b.seat_id)).toContain(bookedSeatId);
  });

  it("is idempotent — a second run repairs nothing", async () => {
    await repairLegacyHallLayouts({ demoLayout: DEMO_LAYOUT, isLegacyLayout });
    expect(await repairLegacyHallLayouts({ demoLayout: DEMO_LAYOUT, isLegacyLayout })).toEqual([]);
  });

  it("never touches an event with a custom layout", async () => {
    const custom = await makeEvent(`Custom hall ${Date.now()}-${Math.random()}`);
    // A host who moved one table himself: not the v1 signature.
    await (await getDb()).prepare("UPDATE tables SET x = ?, y = ? WHERE event_id = ? AND label = ?")
      .run(50, 50, custom.id, "T-01");
    await repairLegacyHallLayouts({ demoLayout: DEMO_LAYOUT, isLegacyLayout });
    const tables = await listTablesWithSeats(custom.id);
    expect(tables.find((t) => t.label === "T-01")!.x).toBe(50);
    expect(tables.find((t) => t.label === "T-01")!.y).toBe(50);
  });
});
