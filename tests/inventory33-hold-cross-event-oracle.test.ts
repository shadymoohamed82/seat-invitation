/**
 * Inventory33 lane D — cross-event seat oracle in the hold/assign
 * paths (tenant-scope sibling of seat-pick-requests / booking-change,
 * which already read the seat WHERE id = ? AND event_id = ?).
 *
 * holdSeat and assignSeatToGuest read the seat (and, through
 * assertSeatEligible, its table) by id alone. The conditional seat
 * UPDATE was event-scoped, so no foreign seat could ever be taken —
 * but the ERROR was an oracle: a guest of event A probing a seat id
 * from event B learned B's table hall (WRONG_HALL), B's accessible
 * flag (ACCESSIBLE_HELD) and whether B's seat was currently held
 * (SEAT_HELD), while a nonexistent id answered SEAT_UNAVAILABLE.
 * Existence and state of another tenant's seat must be
 * indistinguishable from a seat that does not exist.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { updateEventSettings } from "@/features/events";
import { saveGuests } from "@/features/guests";
import { assignSeatToGuest, holdSeat, listSeats, listTables } from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import { validateHallSections } from "@/lib/shared/hall-sections";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "", noteAr: "" },
] as const;

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "OK";
  } catch (err) {
    if (err instanceof BookingError) return err.code;
    throw err;
  }
}

describe("cross-event seat probes answer like a nonexistent seat", () => {
  it("guest hold: foreign table hall is not leaked (WRONG_HALL oracle)", async () => {
    const a = await makeEvent(`Oracle A ${Date.now()}`);
    await updateEventSettings(a.id, { hallSections: validateHallSections(SECTIONS) });
    const [woman] = await saveGuests(a.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);

    const b = await makeEvent(`Oracle B ${Date.now()}`);
    const bTables = await listTables(b.id);
    // Event B's table sits in the men's hall — a fact about B that
    // A's guest must never be able to read through an error code.
    await (await getDb())
      .prepare(`UPDATE tables SET section_id = 'men' WHERE id = ?`)
      .run(bTables[0].id);
    const bSeat = (await listSeats(b.id)).find((s) => s.tableId === bTables[0].id)!;

    const missing = await codeOf(holdSeat(woman.id, "no-such-seat-id"));
    const foreign = await codeOf(holdSeat(woman.id, bSeat.id));
    expect(missing).toBe("SEAT_UNAVAILABLE");
    expect(foreign).toBe(missing);

    // Host assign has the same oracle through the same guard.
    const assignForeign = await codeOf(assignSeatToGuest(a.id, woman.id, bSeat.id));
    expect(assignForeign).toBe("SEAT_UNAVAILABLE");
  });

  it("guest hold: foreign seat HELD state is not leaked (SEAT_HELD oracle)", async () => {
    const a = await makeEvent(`Oracle C ${Date.now()}`);
    const [guestA] = await saveGuests(a.id, [{ name: "Guest A", partySize: 1 }]);

    const b = await makeEvent(`Oracle D ${Date.now()}`);
    const [guestB, guestB2] = await saveGuests(b.id, [
      { name: "Guest B", partySize: 1 },
      { name: "Guest B2", partySize: 1 },
    ]);
    const bSeat = (await listSeats(b.id))[0];
    await holdSeat(guestB.id, bSeat.id);

    // Same-event behaviour is unchanged: B's other guest is told
    // the seat is held, in those words.
    expect(await codeOf(holdSeat(guestB2.id, bSeat.id))).toBe("SEAT_HELD");
    // A's guest probing the same seat learns nothing: the answer
    // is the nonexistent-seat answer.
    const missing = await codeOf(holdSeat(guestA.id, "no-such-seat-id"));
    expect(await codeOf(holdSeat(guestA.id, bSeat.id))).toBe(missing);
    expect(missing).toBe("SEAT_UNAVAILABLE");
  });

  it("positive control: own-event hold still succeeds", async () => {
    const a = await makeEvent(`Oracle E ${Date.now()}`);
    const [guest] = await saveGuests(a.id, [{ name: "Own Guest", partySize: 1 }]);
    const seat = (await listSeats(a.id))[0];
    await expect(holdSeat(guest.id, seat.id)).resolves.toBeTruthy();
    // Idempotent re-hold of the guest's own seat still answers OK.
    await expect(holdSeat(guest.id, seat.id)).resolves.toBeTruthy();
  });
});
