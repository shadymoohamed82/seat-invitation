import { describe, expect, it } from "vitest";
import {
  arrivalsInWindow, decideWalkIn, nearestAlternatives, summarizeSync,
} from "@/lib/shared/door-rush";
import { createEvent, updateEventSettings } from "@/features/events";
import { admitWalkIn, declineWalkIn, joinWaitlist, recordWalkIn } from "@/features/door-rush";
import { checkIn, stillOutside, syncCheckIns } from "@/features/checkin";
import { getDb } from "@/lib/db";

const seat = (id: string, status = "FREE") => ({ id, label: id, status }) as never;
const table = (label: string, x: number, y: number, seats: unknown[]) =>
  ({ label, x, y, seats }) as never;

describe("walk-in policy (pure)", () => {
  it("default host-decides never admits at the door; closed refuses; door-admits admits", () => {
    expect(decideWalkIn("host-decides", { seatless: false, freeSeats: 50, partySize: 2 }).outcome).toBe("pending");
    expect(decideWalkIn("closed", { seatless: false, freeSeats: 50, partySize: 2 }).outcome).toBe("closed");
    expect(decideWalkIn("door-admits", { seatless: false, freeSeats: 50, partySize: 2 }).outcome).toBe("admitted");
  });
  it("door-admits never silently overfills a full seated hall — host decides", () => {
    const d = decideWalkIn("door-admits", { seatless: false, freeSeats: 1, partySize: 4 });
    expect(d).toEqual({ outcome: "pending", reason: "capacity" });
    expect(decideWalkIn("door-admits", { seatless: true, freeSeats: 0, partySize: 4 }).outcome).toBe("admitted");
  });
});

describe("guest recovery alternatives (pure)", () => {
  it("same table first, then nearest tables; never a taken/held seat", () => {
    const tables = [
      table("1", 10, 10, [seat("1-1", "BOOKED"), seat("1-2"), seat("1-3", "HELD")]),
      table("2", 20, 10, [seat("2-1"), seat("2-2")]),
      table("9", 90, 90, [seat("9-1")]),
    ];
    const alts = nearestAlternatives(tables, "1-1", 3);
    expect(alts.map((a) => a.seatId)).toEqual(["1-2", "2-1", "2-2"]);
    expect(alts[0].sameTable).toBe(true);
  });
  it("full hall = no alternatives, honestly empty", () => {
    const tables = [table("1", 10, 10, [seat("1-1", "BOOKED")])];
    expect(nearestAlternatives(tables, "1-1", 2)).toEqual([]);
  });
});

describe("rush + sync summary (pure)", () => {
  it("arrivals in the last 10 minutes is a fact count", () => {
    const now = new Date("2027-06-01T19:20:00Z");
    expect(arrivalsInWindow(
      ["2027-06-01T19:15:00Z", "2027-06-01T19:05:00Z", null, "junk"], now, 10,
    )).toBe(1);
  });
  it("sync summary names duplicates/conflicts, never hides them", () => {
    const s = summarizeSync({
      accepted: [
        { operationId: "a", result: { ok: true, alreadyEntered: false } },
        { operationId: "b", result: { ok: true, alreadyEntered: true, duplicateScan: true, guestName: "Mona", enteredAt: "2027-06-01T19:02:00Z" } },
      ] as never,
      rejected: [{ operationId: "c", reason: "Unknown entry code", permanent: true }],
    });
    expect(s).toMatchObject({ accepted: 1, duplicates: 1, rejected: 1 });
    expect(s.conflicts[0]).toMatchObject({ guestName: "Mona" });
  });
});

describe("walk-in store (migration 032)", () => {
  it("host-decides: recorded pending, counted nowhere; host admit counts arrived+expected; replay idempotent", async () => {
    const event = await createEvent({
      name: "Rush Dinner", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    expect(event.walkinPolicy).toBe("host-decides");
    const w = await recordWalkIn(event.id, {
      name: "Walk In Wendy", partySize: 3, operationId: "op-walk-1",
      scannedAt: "2027-06-01T19:05:00.000Z",
    });
    expect(w.outcome).toBe("pending");
    const replay = await recordWalkIn(event.id, {
      name: "Walk In Wendy", partySize: 3, operationId: "op-walk-1",
      scannedAt: "2027-06-01T19:06:00.000Z",
    });
    expect(replay.guestId).toBe(w.guestId);
    let counts = await stillOutside(event.id);
    expect(counts).toMatchObject({ arrived: 0, expected: 0 });
    expect(counts.pendingApproval.map((g) => g.guestId)).not.toContain(w.guestId);
    const admitted = await admitWalkIn(event.id, w.guestId);
    expect(admitted.outcome).toBe("admitted");
    counts = await stillOutside(event.id);
    expect(counts).toMatchObject({ arrived: 3, expected: 3 });
    // Admitting twice never double-counts.
    await admitWalkIn(event.id, w.guestId);
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 3, expected: 3 });
  });

  it("door-admits admits immediately; closed refuses and records nothing; decline keeps honest record uncounted", async () => {
    const event = await createEvent({
      name: "Rush Two", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    await updateEventSettings(event.id, { walkinPolicy: "door-admits" } as never);
    const w = await recordWalkIn(event.id, {
      name: "Fast Fred", partySize: 2, operationId: "op-walk-2",
      scannedAt: "2027-06-01T19:05:00.000Z",
    });
    expect(w.outcome).toBe("admitted");
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 2, expected: 2 });

    await updateEventSettings(event.id, { walkinPolicy: "closed" } as never);
    const refused = await recordWalkIn(event.id, {
      name: "No Entry Ned", partySize: 1, operationId: "op-walk-3",
      scannedAt: "2027-06-01T19:07:00.000Z",
    });
    expect(refused.outcome).toBe("closed");
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 2, expected: 2 });

    await updateEventSettings(event.id, { walkinPolicy: "host-decides" } as never);
    const p = await recordWalkIn(event.id, {
      name: "Pending Pam", partySize: 1, operationId: "op-walk-4",
      scannedAt: "2027-06-01T19:08:00.000Z",
    });
    await declineWalkIn(event.id, p.guestId);
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 2, expected: 2 });
    const db = await getDb();
    const row = await db.prepare(`SELECT status FROM guests WHERE id = ?`).get(p.guestId) as { status: string };
    expect(row.status).toBe("DECLINED");
  });

  it("waitlist join is idempotent and stamps the guest for the host inbox", async () => {
    const event = await createEvent({
      name: "Full Hall", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    const w = await recordWalkIn(event.id, {
      name: "Waiting Walt", partySize: 1, operationId: "op-walk-5",
      scannedAt: "2027-06-01T19:05:00.000Z",
    });
    const first = await joinWaitlist(w.guestId);
    const second = await joinWaitlist(w.guestId);
    expect(first.waitlistAt).toBeTruthy();
    expect(second.waitlistAt).toBe(first.waitlistAt);
  });
});

describe("offline conflict honesty", () => {
  it("two devices, same guest: earliest entry wins, second sync is a named duplicate, count moves once", async () => {
    const event = await createEvent({
      name: "Offline Night", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    await updateEventSettings(event.id, { walkinPolicy: "door-admits" } as never);
    const w = await recordWalkIn(event.id, {
      name: "Offline Olga", partySize: 1, operationId: "op-walk-6",
      scannedAt: "2027-06-01T19:01:00.000Z",
    });
    // A second device had queued a manual check-in for the same guest.
    const sync = await syncCheckIns([{
      operationId: "op-device-b", guestId: w.guestId, method: "manual-name",
      scannedAt: "2027-06-01T19:03:00.000Z", eventId: event.id,
    }]);
    expect(sync.accepted).toHaveLength(1);
    expect(sync.accepted[0].result).toMatchObject({
      ok: true, alreadyEntered: true, duplicateScan: true,
      enteredAt: "2027-06-01T19:01:00.000Z",
    });
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 1, expected: 1 });
    // Replay of the SAME operation is not a conflict.
    const replay = await checkIn({
      operationId: "op-device-b", guestId: w.guestId, method: "manual-name",
      scannedAt: "2027-06-01T19:03:00.000Z", eventId: event.id,
    });
    expect(replay).toMatchObject({ ok: true, alreadyEntered: true });
    expect((replay as { duplicateScan?: boolean }).duplicateScan).toBeFalsy();
  });
});

describe("concurrency: door double-scan race", () => {
  it("parallel scans of one guest: exactly one first entry, count moves once", async () => {
    const event = await createEvent({
      name: "Race Night", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    await updateEventSettings(event.id, { walkinPolicy: "door-admits" } as never);
    const w = await recordWalkIn(event.id, {
      name: "Race Rita", partySize: 2, operationId: "op-race-0",
      scannedAt: "2027-06-01T19:01:00.000Z",
    });
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => checkIn({
        operationId: `op-race-${i + 1}`, guestId: w.guestId, method: "manual-name",
        scannedAt: "2027-06-01T19:02:00.000Z", eventId: event.id,
      })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && !r.alreadyEntered)).toHaveLength(0);
    expect(await stillOutside(event.id)).toMatchObject({ arrived: 2, expected: 2 });
  });

  it("parallel replay of one offline walk-in creates exactly one guest", async () => {
    const event = await createEvent({
      name: "Race Two", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "private", generalOpen: false,
    } as never);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => recordWalkIn(event.id, {
        name: "Same Sam", partySize: 1, operationId: "op-race-same",
        scannedAt: "2027-06-01T19:01:00.000Z",
      })),
    );
    expect(new Set(results.map((r) => r.guestId)).size).toBe(1);
  });
});
