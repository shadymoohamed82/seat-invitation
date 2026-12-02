/**
 * v2.6 (P1-3) — keep-apart rules, enforced on EVERY path that puts a
 * guest at a table: self-pick (hold), host assign, and suggestions.
 * A refused pick says why; the rule is visible and removable.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import {
  addKeepApart,
  keptApartFrom,
  listKeepApart,
  removeKeepApart,
  tableViolatesKeepApart,
} from "@/lib/keep-apart";
import {
  assignSeatToGuest,
  BookingError,
  holdSeat,
  suggestSeating,
} from "@/lib/booking";

useTempDb();

describe("keep-apart rules", () => {
  let eventId: string;
  let guestA: string;
  let guestB: string;
  let guestC: string;

  beforeEach(() => {
    const event = makeEvent(`Keep Apart ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [a, b, c] = saveGuests(eventId, [
      { name: "Alpha", partySize: 1 },
      { name: "Beta", partySize: 1 },
      { name: "Gamma", partySize: 1 },
    ]);
    guestA = a.id;
    guestB = b.id;
    guestC = c.id;
  });

  it("adds, lists, and removes a rule; duplicates and self-pairs are refused", () => {
    const rule = addKeepApart(eventId, guestA, guestB);
    expect(rule.guestAName).toBe("Alpha");
    expect(rule.guestBName).toBe("Beta");
    expect(listKeepApart(eventId)).toHaveLength(1);
    expect(keptApartFrom(eventId, guestA)).toEqual([guestB]);
    expect(keptApartFrom(eventId, guestB)).toEqual([guestA]);
    expect(() => addKeepApart(eventId, guestB, guestA)).toThrow(/already kept apart/);
    expect(() => addKeepApart(eventId, guestA, guestA)).toThrow(/themselves/);
    expect(removeKeepApart(eventId, rule.id)).toBe(true);
    expect(listKeepApart(eventId)).toHaveLength(0);
    expect(removeKeepApart(eventId, rule.id)).toBe(false);
  });

  it("a guest cannot hold a seat at a table holding a kept-apart guest", () => {
    addKeepApart(eventId, guestA, guestB);
    const seats = listSeats(eventId);
    const tableId = seats[0].tableId;
    const tableSeats = seats.filter((s) => s.tableId === tableId);
    holdSeat(guestA, tableSeats[0].id);
    expect(() => holdSeat(guestB, tableSeats[1].id)).toThrow(BookingError);
    expect(() => holdSeat(guestB, tableSeats[1].id)).toThrowError(/must not sit with/);
    // Another table is fine.
    const otherTable = seats.find((s) => s.tableId !== tableId)!;
    expect(() => holdSeat(guestB, otherTable.id)).not.toThrow();
    // And a third guest may sit with either of them.
    expect(tableViolatesKeepApart(eventId, tableId, guestC)).toBe(false);
  });

  it("the host assign respects keep-apart too", () => {
    addKeepApart(eventId, guestA, guestB);
    const seats = listSeats(eventId);
    const tableSeats = seats.filter((s) => s.tableId === seats[0].tableId);
    assignSeatToGuest(eventId, guestA, tableSeats[0].id);
    expect(() => assignSeatToGuest(eventId, guestB, tableSeats[1].id)).toThrowError(
      /must not share a table/,
    );
  });

  it("suggestions never seat kept-apart guests on one table", () => {
    addKeepApart(eventId, guestA, guestB);
    const suggestions = suggestSeating(eventId);
    const byGuest = new Map(suggestions.map((s) => [s.guestId, s.tableLabel]));
    const aTable = byGuest.get(guestA);
    const bTable = byGuest.get(guestB);
    expect(aTable).toBeDefined();
    expect(bTable).toBeDefined();
    expect(aTable).not.toBe(bTable);
  });
});
