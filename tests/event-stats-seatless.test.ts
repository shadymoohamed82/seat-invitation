/**
 * Phase 3, M5 — eventStats on a seatless event counts by guest STATUS.
 *
 * With no seats there are no bookings, so the old seat-based counts
 * read 0 and every confirmed guest showed as a shortfall. Now:
 * - confirmed / arrived count PEOPLE (SUM of party_size) by status.
 * - meals count per guest by status (one choice per party, times
 *   the party size — the same choice the seated path spreads across
 *   that party's seats).
 * - shortfalls are always [] — a shortfall is a seating concept.
 * - invited / declined / pending / attendancePct keep their
 *   definitions (attendance is still arrived / (invited − declined)).
 * The seated numbers are pinned separately in
 * tests/event-stats-seated-pinned.test.ts and must not move.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createEvent, eventStats, mealBookingCounts } from "@/features/events";
import { saveGuests, getGuestById } from "@/features/guests";
import { confirmBooking, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";

await useTempDb();

async function makeSeatlessEvent(
  name: string,
  opts?: { mealOptions?: string[] },
) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    ...(opts?.mealOptions !== undefined ? { mealOptions: opts.mealOptions } : {}),
  });
}

describe("eventStats seatless — counts by guest status (M5)", () => {
  it("counts confirmed/arrived/meals by status, no shortfalls", async () => {
    const event = await makeSeatlessEvent(`Reception ${Date.now()}`, {
      mealOptions: ["Meat", "Vegetarian"],
    });
    const [a, b, c, d, e] = await saveGuests(event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 3 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
      { name: "E", partySize: 2 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Vegetarian", null);
    await confirmBooking(c.id, "Meat", null);
    await checkIn({
      code: (await getGuestById(c.id))!.entryCode!,
      operationId: `op-seatless-c-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    await declineInvitation(d.id);

    const s = await eventStats(event.id);
    expect(s.invited).toBe(9); // 2 + 3 + 1 + 1 + 2
    // People, not seats: A 2 + B 3 + C 1 = 6 (the old seat count
    // would have read 0 — there are no bookings at all).
    expect(s.confirmed).toBe(6);
    expect(s.arrived).toBe(1);
    expect(s.declined).toBe(1);
    expect(s.pending).toBe(2);
    // Meals per guest by status: Meat A×2 + C×1, Vegetarian B×3.
    expect(s.meals).toEqual({ Meat: 3, Vegetarian: 3 });
    // Attendance: arrived 1 / (invited 9 − declined 1) = 12.5% → 13.
    expect(s.attendancePct).toBe(13);
    expect(s.pendingApproval).toBe(0);
    // No seats, no shortfalls — every confirmed guest used to show
    // here with their whole party missing.
    expect(s.shortfalls).toEqual([]);
    // The four cards sum to Invited again (6 + 1 + 2 = 9).
    expect(s.confirmed + s.declined + s.pending).toBe(s.invited);
  });

  it("seatless with no meals: empty meals, counts still by status", async () => {
    const event = await makeSeatlessEvent(`No Meals ${Date.now()}`, {
      mealOptions: [],
    });
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 1 },
    ]);
    await confirmBooking(a.id, null, null);
    const s = await eventStats(event.id);
    expect(s.invited).toBe(3);
    expect(s.confirmed).toBe(2);
    expect(s.arrived).toBe(0);
    expect(s.pending).toBe(1);
    expect(s.meals).toEqual({});
    expect(s.attendancePct).toBe(0);
    expect(s.shortfalls).toEqual([]);
  });

  it("mealBookingCounts follows the same rule (delete-warning counts)", async () => {
    const event = await makeSeatlessEvent(`Counts ${Date.now()}`, {
      mealOptions: ["Meat", "Vegetarian"],
    });
    const [a, b] = await saveGuests(event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 3 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Vegetarian", null);
    // Per guest by status: Meat 2 (one party of 2), Vegetarian 3.
    expect(await mealBookingCounts(event.id)).toEqual({
      Meat: 2,
      Vegetarian: 3,
    });
    // And the seated event still counts per seat.
    const seated = await makeEvent(`Seated Counts ${Date.now()}`);
    const [g] = await saveGuests(seated.id, [{ name: "G", partySize: 1 }]);
    const { holdSeat } = await import("@/features/seating");
    const { listSeats } = await import("@/features/seating");
    await holdSeat(g.id, (await listSeats(seated.id))[0].id);
    await confirmBooking(g.id, "Meat", null);
    expect(await mealBookingCounts(seated.id)).toEqual({ Meat: 1 });
  });
});
