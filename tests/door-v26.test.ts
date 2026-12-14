/**
 * v2.6 (P0-2) — door readiness (API side): the "still outside" list.
 * Name + table + status, from the same data the dashboard has.
 * Declined guests are not "outside" — they are not coming.
 * Arrived guests are not outside either.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { listSeats } from "@/features/seating";
import { listGuests, saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { stillOutside } from "@/features/checkin";
import { confirmBooking, declineInvitation, holdSeat } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";

await useTempDb();

describe("still-outside list", () => {
  let eventId: string;

  beforeEach(async () => {
    const event = await makeEvent(`Door ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [confirmed, invited, declined] = await saveGuests(eventId, [
      { name: "Confirmed Guest", partySize: 2 },
      { name: "Invited Guest", partySize: 1 },
      { name: "Declined Guest", partySize: 1 },
    ]);
    // Confirmed Guest books two seats, then arrives.
    const seats = (await listSeats(eventId)).filter((s) => s.status === "FREE");
    await holdSeat(confirmed.id, seats[0].id);
    await holdSeat(confirmed.id, seats[1].id);
    await confirmBooking(confirmed.id, "Meat", null);
    await declineInvitation(declined.id);
    void invited;
  });

  it("lists the still-outside guests with table + status, and counts arrivals", async () => {
    const result = await stillOutside(eventId);
    expect(result.arrived).toBe(0);
    expect(result.expected).toBe(3); // 2 confirmed + 1 invited people
    expect(result.stillOutside.map((g) => g.guestName)).toEqual([
      "Confirmed Guest",
      "Invited Guest",
    ]);
    const confirmed = result.stillOutside.find((g) => g.guestName === "Confirmed Guest")!;
    expect(confirmed.tableLabel).toBeTruthy();
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.partySize).toBe(2);
    const invited = result.stillOutside.find((g) => g.guestName === "Invited Guest")!;
    expect(invited.tableLabel).toBeNull();
    expect(invited.status).toBe("INVITED");
  });

  it("an arrived guest leaves the list and counts as arrived", async () => {
    // Check the confirmed guest in via their entry code.
    const guestList = await listGuests(eventId);
    const target = guestList.find((g) => g.name === "Confirmed Guest")!;
    const result = await checkIn({
      operationId: newOperationId(),
      code: target.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId,
    });
    expect(result.ok).toBe(true);
    const after = await stillOutside(eventId);
    // Step 3 (C#10-O3): arrived reads in PEOPLE, not guest rows —
    // the Confirmed Guest came as a party of 2, so 2 are inside
    // (the old row count said 1, while `expected` already counted 3
    // people). The door view derives the same figure.
    expect(after.arrived).toBe(2);
    expect(after.stillOutside.map((g) => g.guestName)).toEqual(["Invited Guest"]);
  });
});
