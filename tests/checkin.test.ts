import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { checkIn, syncCheckIns } from "@/features/checkin";
import { confirmBooking, holdSeat } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";

await useTempDb();

/** A guest must CONFIRM before the door lets them in (v2.5, A6) —
 * so the shared setup holds one seat and confirms it. */
async function confirmGuest(eventId: string, guestId: string): Promise<void> {
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guestId, seat.id);
  await confirmBooking(guestId, "Meat", null);
}

describe("check-in idempotency", () => {
  let eventId: string;
  let guestId: string;
  let code: string;

  beforeEach(async () => {
    const event = await makeEvent(`Check-in ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [guest] = await saveGuests(eventId, [{ name: "Arriving Guest", partySize: 1 }]);
    guestId = guest.id;
    code = guest.entryCode!;
    await confirmGuest(eventId, guestId);
  });

  it("an unconfirmed guest is refused with no confirmed booking", async () => {
    const [pending] = await saveGuests(eventId, [{ name: "Not Yet", partySize: 1 }]);
    const result = await checkIn({
      operationId: newOperationId(),
      code: pending.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("NOT_CONFIRMED");
      expect(result.message).toMatch(/no confirmed booking/);
    }
  });

  it("first scan enters the guest and records the scan time", async () => {
    const scannedAt = "2027-03-12T19:02:00.000Z";
    const result = await checkIn({ operationId: newOperationId(), code, scannedAt });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.enteredAt).toBe(scannedAt);
      expect(result.alreadyEntered).toBe(false);
      expect(result.guestId).toBe(guestId);
    }
  });

  it("second scan returns the ORIGINAL entry time and never double-counts", async () => {
    const first = await checkIn({
      operationId: newOperationId(),
      code,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const second = await checkIn({
      operationId: newOperationId(),
      code,
      scannedAt: "2027-03-12T19:05:00.000Z",
    });
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.enteredAt).toBe(first.enteredAt);
      expect(second.alreadyEntered).toBe(true);
    }
  });

  it("replaying the same operation id is a no-op returning the stored entry", async () => {
    const operationId = newOperationId();
    const first = await checkIn({ operationId, code, scannedAt: "2027-03-12T19:02:00.000Z" });
    const replay = await checkIn({ operationId, code, scannedAt: "2027-03-12T19:02:00.000Z" });
    expect(first.ok && replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      // Same entry time, same guest — the replay did not create a second entry.
      expect(replay.enteredAt).toBe(first.enteredAt);
      expect(replay.guestId).toBe(first.guestId);
      expect(replay.alreadyEntered).toBe(true);
    }
  });

  it("an unknown code is rejected", async () => {
    const result = await checkIn({
      operationId: newOperationId(),
      code: "ML-XXXX-XX",
      scannedAt: new Date().toISOString(),
    });
    expect(result.ok).toBe(false);
  });

  it("batch sync reports per-event results, not all-or-nothing", async () => {
    const { accepted, rejected } = await syncCheckIns([
      { operationId: newOperationId(), code, scannedAt: "2027-03-12T19:02:00.000Z" },
      { operationId: newOperationId(), code: "ML-XXXX-XX", scannedAt: "2027-03-12T19:03:00.000Z" },
      { operationId: newOperationId(), code, scannedAt: "2027-03-12T19:04:00.000Z" },
    ]);
    expect(accepted).toHaveLength(2); // first entry + the already-entered replay
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatch(/Unknown entry code/);
  });
});

describe("event-scoped check-in (v1.4)", () => {
  it("a scoped scan only works for its own event's codes", async () => {
    const eventA = await makeEvent(`Door A ${Date.now()}-${Math.random()}`);
    const eventB = await makeEvent(`Door B ${Date.now()}-${Math.random()}`);
    const [guestA] = await saveGuests(eventA.id, [{ name: "Guest A", partySize: 1 }]);
    await confirmGuest(eventA.id, guestA.id);
    const wrong = await checkIn({
      operationId: newOperationId(),
      code: guestA.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
      eventId: eventB.id,
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.error).toBe("NOT_FOUND");
    // The same code, scoped to its own event, works.
    const right = await checkIn({
      operationId: newOperationId(),
      code: guestA.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
      eventId: eventA.id,
    });
    expect(right.ok).toBe(true);
  });

  it("an unscoped scan still works for any event (bare door device)", async () => {
    const event = await makeEvent(`Door open ${Date.now()}-${Math.random()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Guest", partySize: 1 }]);
    await confirmGuest(event.id, guest.id);
    const result = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(result.ok).toBe(true);
  });

  it("the offline outbox keeps its scope when it syncs", async () => {
    const eventA = await makeEvent(`Door sync A ${Date.now()}-${Math.random()}`);
    const eventB = await makeEvent(`Door sync B ${Date.now()}-${Math.random()}`);
    const [guestA] = await saveGuests(eventA.id, [{ name: "Guest A", partySize: 1 }]);
    await confirmGuest(eventA.id, guestA.id);
    const { accepted, rejected } = await syncCheckIns([
      {
        operationId: newOperationId(),
        code: guestA.entryCode!,
        scannedAt: "2027-03-12T19:02:00.000Z",
        eventId: eventB.id, // queued at the wrong door
      },
      {
        operationId: newOperationId(),
        code: guestA.entryCode!,
        scannedAt: "2027-03-12T19:03:00.000Z",
        eventId: eventA.id, // queued at the right door
      },
    ]);
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatch(/Unknown entry code/);
  });
});
