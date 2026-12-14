/**
 * Phase 3, M5 — seated eventStats, pinned BEFORE the seatless change.
 *
 * The seatless branch of eventStats must count by guest STATUS, but
 * the seated branch must stay EXACTLY as today (seat-based, per the
 * eventStats comment — "so it can never lie"). This fixture pins the
 * seated numbers with party sizes > 1 and a shortfall, so the
 * seat-based semantics cannot drift silently when the seatless
 * branch lands:
 * - confirmed counts BOOKED SEATS (CONFIRMED + ARRIVED), not people:
 *   a party of 3 holding 2 seats counts 2, not 3.
 * - meals count PER SEAT from bookings.
 * - shortfalls list confirmed guests whose booked seats are fewer
 *   than their party (here: B, whose party grew to 3 after
 *   confirming 2 seats — the venue-change shape of a shortfall).
 * - attendance is arrived / (invited − declined).
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { eventStats } from "@/features/events";
import { listSeats } from "@/features/seating";
import { getDb } from "@/lib/db";
import { saveGuests, getGuestById } from "@/features/guests";
import { holdSeat, confirmBooking, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";

await useTempDb();

describe("eventStats seated fixture — pinned numbers (M5 regression)", () => {
  let eventId: string;
  let seatIds: string[];

  beforeEach(async () => {
    const event = await makeEvent(`Pinned ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    seatIds = (await listSeats(eventId)).map((s) => s.id);
  });

  it("counts confirmed/arrived/meals by seat and lists the shortfall", async () => {
    const [a, b, c, d, e] = await saveGuests(eventId, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 2 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
      { name: "E", partySize: 2 },
    ]);
    // A: party of 2, two seats, Meat.
    await holdSeat(a.id, seatIds[0]);
    await holdSeat(a.id, seatIds[1]);
    await confirmBooking(a.id, "Meat", null);
    // B: party of 2, two seats, Vegetarian — then the party grows
    // to 3 (the venue-change shape of a shortfall: booked 2 < 3).
    await holdSeat(b.id, seatIds[2]);
    await holdSeat(b.id, seatIds[3]);
    await confirmBooking(b.id, "Vegetarian", null);
    await (await getDb())
      .prepare(`UPDATE guests SET party_size = 3 WHERE id = ?`)
      .run(b.id);
    // C: one seat, Meat, then checks in.
    await holdSeat(c.id, seatIds[4]);
    await confirmBooking(c.id, "Meat", null);
    await checkIn({
      code: (await getGuestById(c.id))!.entryCode!,
      operationId: `op-pinned-c-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    // D declines; E stays invited.
    await declineInvitation(d.id);

    const s = await eventStats(eventId);
    expect(s.invited).toBe(9); // 2 + 3 + 1 + 1 + 2
    // Seat-based, NOT people-based: A 2 + B 2 + C 1 = 5 (B's party
    // is 3 people but holds 2 seats — it counts 2).
    expect(s.confirmed).toBe(5);
    expect(s.arrived).toBe(1);
    expect(s.declined).toBe(1);
    expect(s.pending).toBe(2);
    // Meals per seat from bookings: Meat on A×2 + C×1, Vegetarian B×2.
    expect(s.meals).toEqual({ Meat: 3, Vegetarian: 2 });
    // Attendance: arrived 1 / (invited 9 − declined 1) = 12.5% → 13.
    expect(s.attendancePct).toBe(13);
    expect(s.pendingApproval).toBe(0);
    expect(s.shortfalls).toEqual([
      {
        guestId: b.id,
        guestName: "B",
        partySize: 3,
        bookedSeats: 2,
        missing: 1,
      },
    ]);
  });
});
