/**
 * v2.6 (P1-3) — keep-apart rules, enforced on EVERY path that puts a
 * guest at a table: self-pick (hold), host assign, and suggestions.
 * A refused pick says why; the rule is visible and removable.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import {
  addKeepApart,
  keptApartFrom,
  listKeepApart,
  removeKeepApart,
  tableViolatesKeepApart,
} from "@/features/seating";
import {
  assignSeatToGuest,
  holdSeat,
  suggestSeating,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";

await useTempDb();

describe("keep-apart rules", () => {
  let eventId: string;
  let guestA: string;
  let guestB: string;
  let guestC: string;

  beforeEach(async () => {
    const event = await makeEvent(`Keep Apart ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [a, b, c] = await saveGuests(eventId, [
      { name: "Alpha", partySize: 1 },
      { name: "Beta", partySize: 1 },
      { name: "Gamma", partySize: 1 },
    ]);
    guestA = a.id;
    guestB = b.id;
    guestC = c.id;
  });

  it("adds, lists, and removes a rule; duplicates and self-pairs are refused", async () => {
    const rule = await addKeepApart(eventId, guestA, guestB);
    expect(rule.guestAName).toBe("Alpha");
    expect(rule.guestBName).toBe("Beta");
    expect(await listKeepApart(eventId)).toHaveLength(1);
    expect(await keptApartFrom(eventId, guestA)).toEqual([guestB]);
    expect(await keptApartFrom(eventId, guestB)).toEqual([guestA]);
    await expect(addKeepApart(eventId, guestB, guestA)).rejects.toThrow(/already kept apart/);
    await expect(addKeepApart(eventId, guestA, guestA)).rejects.toThrow(/themselves/);
    expect(await removeKeepApart(eventId, rule.id)).toBe(true);
    expect(await listKeepApart(eventId)).toHaveLength(0);
    expect(await removeKeepApart(eventId, rule.id)).toBe(false);
  });

  it("a guest cannot hold a seat at a table holding a kept-apart guest", async () => {
    await addKeepApart(eventId, guestA, guestB);
    const seats = await listSeats(eventId);
    const tableId = seats[0].tableId;
    const tableSeats = seats.filter((s) => s.tableId === tableId);
    await holdSeat(guestA, tableSeats[0].id);
    await expect(holdSeat(guestB, tableSeats[1].id)).rejects.toThrow(BookingError);
    await expect(holdSeat(guestB, tableSeats[1].id)).rejects.toThrowError(/must not sit with/);
    // Another table is fine.
    const otherTable = seats.find((s) => s.tableId !== tableId)!;
    await holdSeat(guestB, otherTable.id);
    // And a third guest may sit with either of them.
    expect(await tableViolatesKeepApart(eventId, tableId, guestC)).toBe(false);
  });

  it("the host assign respects keep-apart too", async () => {
    await addKeepApart(eventId, guestA, guestB);
    const seats = await listSeats(eventId);
    const tableSeats = seats.filter((s) => s.tableId === seats[0].tableId);
    await assignSeatToGuest(eventId, guestA, tableSeats[0].id);
    await expect(assignSeatToGuest(eventId, guestB, tableSeats[1].id)).rejects.toThrowError(
      /must not share a table/,
    );
  });

  it("suggestions never seat kept-apart guests on one table", async () => {
    await addKeepApart(eventId, guestA, guestB);
    const suggestions = await suggestSeating(eventId);
    const byGuest = new Map(suggestions.map((s) => [s.guestId, s.tableLabel]));
    const aTable = byGuest.get(guestA);
    const bTable = byGuest.get(guestB);
    expect(aTable).toBeDefined();
    expect(bTable).toBeDefined();
    expect(aTable).not.toBe(bTable);
  });
});
