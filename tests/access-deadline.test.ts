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
  isNumbersFrozen,
  listSeats,
  setNumbersDeadline,
} from "@/lib/events";
import { getGuestById, saveGuests } from "@/lib/guests";
import {
  BookingError,
  confirmBooking,
  holdSeat,
  suggestSeating,
} from "@/lib/booking";

useTempDb();

describe("access requests", () => {
  let eventId: string;

  beforeEach(() => {
    const event = makeEvent(`Access ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    // The demo hall's bottom-row tables are the accessible ones —
    // mark them explicitly (the seeded hall types do this already).
    getDb()
      .prepare(`UPDATE tables SET accessible = 1 WHERE event_id = ? AND label IN ('T-05', 'T-08')`)
      .run(eventId);
  });

  it("confirm stores a structured access request, visible on the guest", () => {
    const [g] = saveGuests(eventId, [{ name: "Wheelchair Guest", partySize: 1 }]);
    const seats = listSeats(eventId).filter((s) => s.status === "FREE");
    holdSeat(g.id, seats[0].id);
    confirmBooking(g.id, "Meat", null, { accessRequest: "step-free" });
    expect(getGuestById(g.id)?.accessRequest).toBe("step-free");
    expect(getGuestById(g.id)?.note).toBeNull();
  });

  it("suggestions seat an access-request guest at an accessible table", () => {
    const [accessGuest] = saveGuests(eventId, [{ name: "Needs Access", partySize: 1 }]);
    // Give them an access request while still INVITED (set directly —
    // confirm would seat them; suggestions run before confirming).
    getDb()
      .prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("entrance", accessGuest.id);
    const [other] = saveGuests(eventId, [{ name: "Other", partySize: 1 }]);
    void other;
    const suggestions = suggestSeating(eventId);
    const mine = suggestions.find((s) => s.guestId === accessGuest.id);
    expect(mine).toBeDefined();
    const table = getDb()
      .prepare(`SELECT accessible FROM tables WHERE event_id = ? AND label = ?`)
      .get(eventId, mine!.tableLabel) as { accessible: number };
    expect(table.accessible).toBe(1);
  });

  it("an accessible seat is held back while an access-request guest waits", () => {
    const [waiting] = saveGuests(eventId, [{ name: "Waiting", partySize: 1 }]);
    getDb()
      .prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("step-free", waiting.id);
    const [plain] = saveGuests(eventId, [{ name: "Plain", partySize: 1 }]);
    const accessibleSeat = listSeats(eventId).find(
      (s) => s.tableLabel === "T-05" && s.status === "FREE",
    )!;
    expect(() => holdSeat(plain.id, accessibleSeat.id)).toThrow(BookingError);
    expect(() => holdSeat(plain.id, accessibleSeat.id)).toThrowError(/kept free/);
    // The waiting guest CAN take it.
    expect(() => holdSeat(waiting.id, accessibleSeat.id)).not.toThrow();
  });

  it("after the deadline the hold-back lifts", () => {
    const [waiting] = saveGuests(eventId, [{ name: "Waiting", partySize: 1 }]);
    getDb()
      .prepare(`UPDATE guests SET access_request = ? WHERE id = ?`)
      .run("step-free", waiting.id);
    const [plain] = saveGuests(eventId, [{ name: "Plain", partySize: 1 }]);
    setNumbersDeadline(eventId, new Date(Date.now() - 60_000).toISOString());
    const accessibleSeat = listSeats(eventId).find(
      (s) => s.tableLabel === "T-05" && s.status === "FREE",
    )!;
    expect(() => holdSeat(plain.id, accessibleSeat.id)).not.toThrow();
  });
});

describe("numbers deadline", () => {
  it("isNumbersFrozen follows the deadline; setNumbersDeadline names the affected", () => {
    const event = makeEvent(`Deadline ${Date.now()}-${Math.random()}`);
    expect(isNumbersFrozen(getEvent(event.id)!)).toBe(false);
    const [g] = saveGuests(event.id, [{ name: "Confirmed One", partySize: 1 }]);
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    holdSeat(g.id, seats[0].id);
    confirmBooking(g.id, "Meat", null);
    const moved = setNumbersDeadline(event.id, new Date(Date.now() + 3600_000).toISOString());
    expect(moved.affected).toHaveLength(1);
    expect(moved.affected[0].guestName).toBe("Confirmed One");
    expect(isNumbersFrozen(getEvent(event.id)!)).toBe(false);
    setNumbersDeadline(event.id, new Date(Date.now() - 1000).toISOString());
    expect(isNumbersFrozen(getEvent(event.id)!)).toBe(true);
    const cleared = setNumbersDeadline(event.id, null);
    expect(cleared.event.numbersDeadline).toBeNull();
    expect(isNumbersFrozen(getEvent(event.id)!)).toBe(false);
  });

  it("a bad deadline is refused with a reason", () => {
    const event = makeEvent(`Bad Deadline ${Date.now()}-${Math.random()}`);
    expect(() => setNumbersDeadline(event.id, "not-a-date")).toThrowError(/valid date/);
  });
});
