/**
 * v2.6 (P0-4 + P1-4) — structured access requests and the numbers
 * deadline freeze. An access request is a flag, not a note: it is
 * visible on the dashboard, suggestions seat the guest at an
 * accessible table, and accessible seats are held back for such
 * guests until the deadline — then released.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import {
  getEvent,
  setNumbersDeadline,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { isNumbersFrozen } from "@/lib/shared/numbers-deadline";
import { getGuestById, saveGuests } from "@/features/guests";
import {
  confirmBooking,
  holdSeat,
  suggestSeating,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";

await useTempDb();

describe("access requests", () => {
  let eventId: string;

  beforeEach(async () => {
    const event = await makeEvent(`Access ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    // The demo hall's bottom-row tables are the accessible ones —
    // mark them explicitly (the seeded hall types do this already).
    await (await getDb()).prepare(`UPDATE tables SET accessible = 1 WHERE event_id = ? AND label IN ('T-05', 'T-08')`)
      .run(eventId);
  });

  it("confirm stores a structured access request, visible on the guest", async () => {
    const [g] = await saveGuests(eventId, [{ name: "Wheelchair Guest", partySize: 1 }]);
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(g.id, seats[0].id);
    await confirmBooking(g.id, "Meat", null, { accessRequest: "step-free" });
    expect((await getGuestById(g.id))?.accessRequest).toBe("step-free");
    expect((await getGuestById(g.id))?.note).toBeNull();
  });

  it("suggestions seat an access-request guest at an accessible table", async () => {
    const [accessGuest] = await saveGuests(eventId, [{ name: "Needs Access", partySize: 1 }]);
    // Give them an access request while still INVITED (set directly —
    // confirm would seat them; suggestions run before confirming).
    await (await getDb()).prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("entrance", accessGuest.id);
    const [other] = await saveGuests(eventId, [{ name: "Other", partySize: 1 }]);
    void other;
    const suggestions = await suggestSeating(eventId);
    const mine = suggestions.find((s) => s.guestId === accessGuest.id);
    expect(mine).toBeDefined();
    const table = await (await getDb()).prepare(`SELECT accessible FROM tables WHERE event_id = ? AND label = ?`)
      .get(eventId, mine!.tableLabel) as { accessible: number };
    expect(table.accessible).toBe(1);
  });

  it("an accessible seat is held back while an access-request guest waits", async () => {
    const [waiting] = await saveGuests(eventId, [{ name: "Waiting", partySize: 1 }]);
    await (await getDb()).prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("step-free", waiting.id);
    const [plain] = await saveGuests(eventId, [{ name: "Plain", partySize: 1 }]);
    const accessibleSeat = (await listSeats(eventId)).find(
      (s) => s.tableLabel === "T-05" && s.status === "FREE",
    )!;
    await expect(holdSeat(plain.id, accessibleSeat.id)).rejects.toThrow(BookingError);
    await expect(holdSeat(plain.id, accessibleSeat.id)).rejects.toThrowError(/kept free/);
    // The waiting guest CAN take it.
    await holdSeat(waiting.id, accessibleSeat.id);
  });

  it("after the deadline the hold-back lifts", async () => {
    const [waiting] = await saveGuests(eventId, [{ name: "Waiting", partySize: 1 }]);
    await (await getDb()).prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("step-free", waiting.id);
    const [plain] = await saveGuests(eventId, [{ name: "Plain", partySize: 1 }]);
    await setNumbersDeadline(eventId, new Date(Date.now() - 60_000).toISOString());
    const accessibleSeat = (await listSeats(eventId)).find(
      (s) => s.tableLabel === "T-05" && s.status === "FREE",
    )!;
    await holdSeat(plain.id, accessibleSeat.id);
  });
});

describe("numbers deadline", () => {
  it("isNumbersFrozen follows the deadline; setNumbersDeadline names the affected", async () => {
    const event = await makeEvent(`Deadline ${Date.now()}-${Math.random()}`);
    expect(isNumbersFrozen((await getEvent(event.id))!)).toBe(false);
    const [g] = await saveGuests(event.id, [{ name: "Confirmed One", partySize: 1 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(g.id, seats[0].id);
    await confirmBooking(g.id, "Meat", null);
    const moved = await setNumbersDeadline(event.id, new Date(Date.now() + 3600_000).toISOString());
    expect(moved.affected).toHaveLength(1);
    expect(moved.affected[0].guestName).toBe("Confirmed One");
    expect(isNumbersFrozen((await getEvent(event.id))!)).toBe(false);
    await setNumbersDeadline(event.id, new Date(Date.now() - 1000).toISOString());
    expect(isNumbersFrozen((await getEvent(event.id))!)).toBe(true);
    const cleared = await setNumbersDeadline(event.id, null);
    expect(cleared.event.numbersDeadline).toBeNull();
    expect(isNumbersFrozen((await getEvent(event.id))!)).toBe(false);
  });

  it("isNumbersFrozen edges: null and invalid deadlines never freeze (E1)", () => {
    // Plan E1 unit pin for the shared leaf: only a parseable,
    // already-passed deadline freezes.
    expect(isNumbersFrozen({ numbersDeadline: null })).toBe(false);
    expect(isNumbersFrozen({ numbersDeadline: "not-a-date" })).toBe(false);
    expect(isNumbersFrozen({ numbersDeadline: "" })).toBe(false);
    expect(
      isNumbersFrozen({
        numbersDeadline: new Date(Date.now() + 3600_000).toISOString(),
      }),
    ).toBe(false);
    expect(
      isNumbersFrozen({
        numbersDeadline: new Date(Date.now() - 1000).toISOString(),
      }),
    ).toBe(true);
  });

  it("a bad deadline is refused with a reason", async () => {
    const event = await makeEvent(`Bad Deadline ${Date.now()}-${Math.random()}`);
    await expect(setNumbersDeadline(event.id, "not-a-date")).rejects.toThrowError(/valid date/);
  });
});
