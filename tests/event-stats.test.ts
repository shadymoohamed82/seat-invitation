/**
 * Dashboard counters (v2.4, item 6 — Shady: "counters don't add up
 * after the first check-in").
 *
 * The bug, reproduced: a guest who checks in flips CONFIRMED →
 * ARRIVED, and Confirmed counted only CONFIRMED — so the Confirmed
 * card dropped by 1 at the door and the four cards no longer summed
 * to Invited. The fix: Confirmed counts CONFIRMED + ARRIVED.
 *
 * Attendance also changed definition in this round: it was
 * (confirmed + arrived) / invited — a confirmation rate wearing the
 * Attendance label — and is now arrived / invited, actual
 * attendance. Both are pinned here so neither can drift back.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats, eventStats } from "@/lib/events";
import { saveGuests, getGuestById } from "@/lib/guests";
import { holdSeat, confirmBooking } from "@/lib/booking";
import { checkIn } from "@/lib/checkin";

useTempDb();

describe("eventStats after check-in", () => {
  let eventId: string;
  let seatIds: string[];

  beforeEach(() => {
    const event = makeEvent(`Stats ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatIds = listSeats(eventId).map((s) => s.id);
  });

  function book(guestId: string, seatIdx: number) {
    holdSeat(guestId, seatIds[seatIdx]);
    confirmBooking(guestId, "Meat", null);
  }

  it("the four cards sum to Invited after guests check in", () => {
    const [a, b, c, d] = saveGuests(eventId, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
    ]);
    book(a.id, 0);
    book(b.id, 1);
    checkIn({
      code: getGuestById(a.id)!.entryCode!,
      operationId: `op-stats-a-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    checkIn({
      code: getGuestById(b.id)!.entryCode!,
      operationId: `op-stats-b-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const s = eventStats(eventId);
    expect(s.invited).toBe(4);
    expect(s.arrived).toBe(2);
    // Confirmed still counts the checked-in guests.
    expect(s.confirmed).toBe(2);
    expect(s.declined).toBe(0);
    expect(s.pending).toBe(2);
    expect(s.confirmed + s.declined + s.pending).toBe(s.invited);
  });

  it("attendance is arrived / invited, not confirmed / invited", () => {
    const [a, b, c, d] = saveGuests(eventId, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
    ]);
    // Two confirm, one of them checks in: attendance is 1/4 = 25%,
    // not the old (confirmed + arrived) / invited = 50%.
    book(a.id, 0);
    book(b.id, 1);
    checkIn({
      code: getGuestById(a.id)!.entryCode!,
      operationId: `op-stats-c-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const s = eventStats(eventId);
    expect(s.attendancePct).toBe(25);
  });

  it("zero guests is zero everywhere, including attendance", () => {
    const s = eventStats(eventId);
    expect(s).toEqual({
      invited: 0,
      confirmed: 0,
      declined: 0,
      pending: 0,
      arrived: 0,
      meals: {},
      attendancePct: 0,
      pendingApproval: 0,
      shortfalls: [],
    });
  });
});
