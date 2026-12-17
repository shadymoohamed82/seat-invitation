/**
 * Backend coherence: ONE seating rule set on EVERY path that puts a
 * guest at a table. holdSeat (guest self-pick) already enforces
 * separated halls (WRONG_HALL), keep-apart (KEEP_APART) and the
 * accessible hold-back (ACCESSIBLE_HELD). The host assign, the host
 * swap and the confirmed guest's seat change must enforce the same
 * rules — a rule the host set must not be breakable by another tap,
 * and moving a table to the other hall must not strand its booked
 * guests there (the guest-side move already releases stray seats).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  assignGuestSection,
  assignTableSection,
  createEvent,
  updateEventSettings,
} from "@/features/events";
import { saveGuests } from "@/features/guests";
import {
  addKeepApart,
  assignSeatToGuest,
  changeSeatAndMeal,
  confirmBooking,
  holdSeat,
  listSeats,
  listTables,
  swapGuestSeats,
} from "@/features/seating";
import { validateHallSections } from "@/lib/shared/hall-sections";

await useTempDb();

const SECTIONS = [
  { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: "2027-03-12T20:00:00", gateEn: "East gate", gateAr: "البوابة الشرقية", noteEn: "", noteAr: "" },
  { id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: "2027-03-12T21:30:00", gateEn: "West gate", gateAr: "البوابة الغربية", noteEn: "", noteAr: "" },
] as const;

async function sectionEvent(name: string) {
  const ev = await createEvent({
    name, date: "2027-03-12T19:00:00", venueId: "grand-hall",
    hallSections: validateHallSections(SECTIONS),
  });
  const tables = await listTables(ev.id);
  await assignTableSection(ev.id, tables[0].id, "men");
  await assignTableSection(ev.id, tables[1].id, "women");
  await assignTableSection(ev.id, tables[2].id, "women");
  const seats = await listSeats(ev.id);
  return {
    ev, tables,
    menSeat: seats.find((s) => s.tableId === tables[0].id)!,
    womenSeat: seats.find((s) => s.tableId === tables[1].id)!,
    womenSeat2: seats.find((s) => s.tableId === tables[2].id)!,
  };
}

describe("host assign obeys the separated hall (like holdSeat)", () => {
  it("refuses the other hall, allows her own", async () => {
    const { ev, menSeat, womenSeat } = await sectionEvent(`Assign hall ${Date.now()}`);
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);
    await expect(assignSeatToGuest(ev.id, woman.id, menSeat.id)).rejects.toThrow(/other hall|your hall/);
    await expect(assignSeatToGuest(ev.id, woman.id, womenSeat.id)).resolves.toBeUndefined();
  });

  it("an unassigned guest is refused while halls are separated", async () => {
    const { ev, womenSeat } = await sectionEvent(`Assign unassigned ${Date.now()}`);
    const [guest] = await saveGuests(ev.id, [{ name: "Unplaced", partySize: 1 }]);
    await expect(assignSeatToGuest(ev.id, guest.id, womenSeat.id)).rejects.toThrow(/other hall|your hall/);
  });
});

describe("host swap obeys keep-apart and the separated hall", () => {
  it("refuses a swap that lands a guest with someone they must not sit with", async () => {
    const ev = await makeEvent(`Swap keep-apart ${Date.now()}`);
    const [a, b, c] = await saveGuests(ev.id, [
      { name: "A", partySize: 1 }, { name: "B", partySize: 1 }, { name: "C", partySize: 1 },
    ]);
    const seats = await listSeats(ev.id);
    const tableIds = [...new Set(seats.map((s) => s.tableId))];
    const seatAt = (t: string, skip = 0) => seats.filter((s) => s.tableId === t)[skip];
    await assignSeatToGuest(ev.id, a.id, seatAt(tableIds[0]).id);
    await assignSeatToGuest(ev.id, b.id, seatAt(tableIds[1]).id);
    await assignSeatToGuest(ev.id, c.id, seatAt(tableIds[1], 1).id);
    await addKeepApart(ev.id, a.id, c.id);
    // A <-> B would put A at C's table.
    await expect(swapGuestSeats(ev.id, a.id, b.id)).rejects.toThrow(/must not share a table|must not sit/);
    // Nobody moved.
    const after = await listSeats(ev.id);
    expect(after.find((s) => s.bookedByGuestId === a.id)?.tableId).toBe(tableIds[0]);
    expect(after.find((s) => s.bookedByGuestId === b.id)?.tableId).toBe(tableIds[1]);
  });

  it("a clean swap still works, even when the two swappers are kept apart from each other", async () => {
    const ev = await makeEvent(`Swap clean ${Date.now()}`);
    const [a, b] = await saveGuests(ev.id, [
      { name: "A", partySize: 1 }, { name: "B", partySize: 1 },
    ]);
    const seats = await listSeats(ev.id);
    const tableIds = [...new Set(seats.map((s) => s.tableId))];
    await assignSeatToGuest(ev.id, a.id, seats.find((s) => s.tableId === tableIds[0])!.id);
    await assignSeatToGuest(ev.id, b.id, seats.find((s) => s.tableId === tableIds[1])!.id);
    await addKeepApart(ev.id, a.id, b.id);
    await expect(swapGuestSeats(ev.id, a.id, b.id)).resolves.toBeUndefined();
    const after = await listSeats(ev.id);
    expect(after.find((s) => s.bookedByGuestId === a.id)?.tableId).toBe(tableIds[1]);
    expect(after.find((s) => s.bookedByGuestId === b.id)?.tableId).toBe(tableIds[0]);
  });

  it("refuses a swap across the separated halls", async () => {
    const { ev, menSeat, womenSeat } = await sectionEvent(`Swap halls ${Date.now()}`);
    const [man] = await saveGuests(ev.id, [{ name: "Khalid", partySize: 1, sectionId: "men" }]);
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);
    await assignSeatToGuest(ev.id, man.id, menSeat.id);
    await assignSeatToGuest(ev.id, woman.id, womenSeat.id);
    await expect(swapGuestSeats(ev.id, man.id, woman.id)).rejects.toThrow(/other hall|your hall/);
  });
});

describe("confirmed guest seat change obeys hall + accessible hold-back", () => {
  it("refuses the other hall, allows her own hall", async () => {
    const { ev, menSeat, womenSeat, womenSeat2 } = await sectionEvent(`Change hall ${Date.now()}`);
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);
    await holdSeat(woman.id, womenSeat.id);
    await confirmBooking(woman.id, null, null);
    await expect(changeSeatAndMeal(woman.id, [menSeat.id], null)).rejects.toThrow(/other hall|your hall/);
    await expect(changeSeatAndMeal(woman.id, [womenSeat2.id], null)).resolves.toBeTruthy();
  });

  it("refuses an accessible table while an access guest is still waiting (like holdSeat)", async () => {
    const ev = await makeEvent(`Change accessible ${Date.now()}`);
    const [mover, waiting] = await saveGuests(ev.id, [
      { name: "Mover", partySize: 1 }, { name: "Waiting", partySize: 1 },
    ]);
    const db = await getDb();
    await db.prepare(`UPDATE guests SET access_request = 'step-free' WHERE id = ?`).run(waiting.id);
    const tables = await listTables(ev.id);
    await db.prepare(`UPDATE tables SET accessible = 1 WHERE id = ?`).run(tables[1].id);
    const seats = await listSeats(ev.id);
    const own = seats.find((s) => s.tableId === tables[0].id)!;
    const accessibleSeat = seats.find((s) => s.tableId === tables[1].id)!;
    await holdSeat(mover.id, own.id);
    await confirmBooking(mover.id, null, null);
    await expect(changeSeatAndMeal(mover.id, [accessibleSeat.id], null))
      .rejects.toThrow(/step-free|kept free/);
    // The guest keeps their old seat.
    expect((await listSeats(ev.id)).find((s) => s.id === own.id)?.bookedByGuestId).toBe(mover.id);
  });
});

describe("moving a table to the other hall releases stranded guests", () => {
  it("a booked guest of the old hall is unseated, never stranded in the other hall", async () => {
    const { ev, tables, menSeat } = await sectionEvent(`Table move ${Date.now()}`);
    const [man] = await saveGuests(ev.id, [{ name: "Khalid", partySize: 1, sectionId: "men" }]);
    await assignSeatToGuest(ev.id, man.id, menSeat.id);
    await assignTableSection(ev.id, tables[0].id, "women");
    const seat = (await listSeats(ev.id)).find((s) => s.id === menSeat.id)!;
    expect(seat.status).toBe("FREE");
    expect(seat.bookedByGuestId).toBeNull();
  });

  it("assignGuestSection parity: moving the guest releases the stray seat (existing rule)", async () => {
    const { ev, menSeat } = await sectionEvent(`Guest move ${Date.now()}`);
    const [man] = await saveGuests(ev.id, [{ name: "Khalid", partySize: 1, sectionId: "men" }]);
    await assignSeatToGuest(ev.id, man.id, menSeat.id);
    await assignGuestSection(ev.id, man.id, "women");
    expect((await listSeats(ev.id)).find((s) => s.id === menSeat.id)?.status).toBe("FREE");
    void updateEventSettings;
  });
});

describe("approval-mode seat pick request obeys hall + accessible hold-back", () => {
  it("refuses a request for the other hall at creation, not only at approval", async () => {
    const { createHoldRequest } = await import("@/features/guests");
    const { ev, menSeat, womenSeat } = await sectionEvent(`Request hall ${Date.now()}`);
    await updateEventSettings(ev.id, { pickMode: "approval" });
    const [woman] = await saveGuests(ev.id, [{ name: "Noura", partySize: 1, sectionId: "women" }]);
    await expect(createHoldRequest(woman.id, menSeat.id)).rejects.toThrow(/other hall|your hall/);
    await expect(createHoldRequest(woman.id, womenSeat.id)).resolves.toBeTruthy();
  });
});
