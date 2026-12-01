import { beforeEach, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/lib/guests";
import { checkIn, syncCheckIns } from "@/lib/checkin";
import { newOperationId } from "@/lib/tokens";

useTempDb();

describe("check-in idempotency", () => {
  let eventId: string;
  let guestId: string;
  let code: string;

  beforeEach(() => {
    const event = makeEvent(`Check-in ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    const [guest] = saveGuests(eventId, [{ name: "Arriving Guest", partySize: 1 }]);
    guestId = guest.id;
    code = guest.entryCode!;
  });

  it("first scan enters the guest and records the scan time", () => {
    const scannedAt = "2027-03-12T19:02:00.000Z";
    const result = checkIn({ operationId: newOperationId(), code, scannedAt });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.enteredAt).toBe(scannedAt);
      expect(result.alreadyEntered).toBe(false);
      expect(result.guestId).toBe(guestId);
    }
  });

  it("second scan returns the ORIGINAL entry time and never double-counts", () => {
    const first = checkIn({
      operationId: newOperationId(),
      code,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    const second = checkIn({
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

  it("replaying the same operation id is a no-op returning the stored entry", () => {
    const operationId = newOperationId();
    const first = checkIn({ operationId, code, scannedAt: "2027-03-12T19:02:00.000Z" });
    const replay = checkIn({ operationId, code, scannedAt: "2027-03-12T19:02:00.000Z" });
    expect(first.ok && replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      // Same entry time, same guest — the replay did not create a second entry.
      expect(replay.enteredAt).toBe(first.enteredAt);
      expect(replay.guestId).toBe(first.guestId);
      expect(replay.alreadyEntered).toBe(true);
    }
  });

  it("an unknown code is rejected", () => {
    const result = checkIn({
      operationId: newOperationId(),
      code: "ML-XXXX-XX",
      scannedAt: new Date().toISOString(),
    });
    expect(result.ok).toBe(false);
  });

  it("batch sync reports per-event results, not all-or-nothing", () => {
    const { accepted, rejected } = syncCheckIns([
      { operationId: newOperationId(), code, scannedAt: "2027-03-12T19:02:00.000Z" },
      { operationId: newOperationId(), code: "ML-XXXX-XX", scannedAt: "2027-03-12T19:03:00.000Z" },
      { operationId: newOperationId(), code, scannedAt: "2027-03-12T19:04:00.000Z" },
    ]);
    expect(accepted).toHaveLength(2); // first entry + the already-entered replay
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatch(/Unknown entry code/);
  });
});
