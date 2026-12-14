/**
 * Check-in (v2.5): A6 — an unconfirmed guest is refused, never
 * counted; A7 — an invalid code is "invalid code", never queued, and
 * "Sync now" clears permanently rejected scans; B — the optional door
 * PIN (default off) and the 60/min attempt limit.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { isEntryCodeFormat, syncCheckIns } from "@/features/checkin";
import { assignSeatToGuest, confirmBooking, holdSeat } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { updateEventSettings } from "@/features/events";
import { listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { POST as checkInRoute } from "@/app/api/checkin/route";

await useTempDb();

async function confirmedGuest(eventId: string, name = "Guest") {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return guest;
}

describe("entry-code format (A7)", () => {
  it("real codes pass, strange strings do not", async () => {
    expect(isEntryCodeFormat("QW-XR95-PP")).toBe(true);
    expect(isEntryCodeFormat("qw-xr95-pp")).toBe(true);
    expect(isEntryCodeFormat("QW@XR95#PP")).toBe(false);
    expect(isEntryCodeFormat("hello")).toBe(false);
    expect(isEntryCodeFormat("QW-XR95-PP ")).toBe(true);
    expect(isEntryCodeFormat("")).toBe(false);
  });

  it("the route rejects a strange code with 400, never 404 and never a queue", async () => {
    const req = new NextRequest("http://localhost/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId: newOperationId(),
        code: "QW@XR95#PP!!!",
        scannedAt: new Date().toISOString(),
      }),
    });
    const res = await checkInRoute(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/Invalid entry code/);
  });
});

describe("sync clears permanently rejected scans (A7)", () => {
  it("an unknown code is removed from the outbox result, not kept forever", async () => {
    const { accepted, rejected } = await syncCheckIns([
      { operationId: newOperationId(), code: "ML-XXXX-XX", scannedAt: new Date().toISOString() },
    ]);
    expect(accepted).toHaveLength(0);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].permanent).toBe(true);
    expect(rejected[0].error).toBe("NOT_FOUND");
  });

  it("an unconfirmed guest's scan is permanently rejected too", async () => {
    const event = await makeEvent(`Sync unconfirmed ${Date.now()}`);
    const [pending] = await saveGuests(event.id, [{ name: "Pending", partySize: 1 }]);
    const { rejected } = await syncCheckIns([
      {
        operationId: newOperationId(),
        code: pending.entryCode!,
        scannedAt: new Date().toISOString(),
      },
    ]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].permanent).toBe(true);
    expect(rejected[0].error).toBe("NOT_CONFIRMED");
  });

  it("a VIP whose seat the host already booked is let in — the host confirmed that booking", async () => {
    const event = await makeEvent(`Door VIP ${Date.now()}`);
    const [vip] = await saveGuests(event.id, [{ name: "VIP Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await assignSeatToGuest(event.id, vip.id, seat.id);
    const result = await checkIn({
      operationId: newOperationId(),
      code: vip.entryCode!,
      scannedAt: new Date().toISOString(),
    });
    expect(result.ok).toBe(true);
  });
});

describe("door PIN (B)", () => {
  it("off by default: a scoped scan works without a PIN", async () => {
    const event = await makeEvent(`PIN off ${Date.now()}`);
    const guest = await confirmedGuest(event.id);
    const req = new NextRequest("http://localhost/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId: newOperationId(),
        code: guest.entryCode,
        scannedAt: new Date().toISOString(),
        eventId: event.id,
      }),
    });
    const res = await checkInRoute(req);
    expect(res.status).toBe(200);
  });

  it("when set, the wrong PIN is 403 and the right PIN lets the guest in", async () => {
    const event = await makeEvent(`PIN on ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "2468" });
    const guest = await confirmedGuest(event.id);
    const post = (pin?: string) =>
      checkInRoute(
        new NextRequest("http://localhost/api/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operationId: newOperationId(),
            code: guest.entryCode,
            scannedAt: new Date().toISOString(),
            eventId: event.id,
            ...(pin ? { pin } : {}),
          }),
        }),
      );
    expect((await post()).status).toBe(403);
    expect((await post("0000")).status).toBe(403);
    expect((await post("2468")).status).toBe(200);
  });

  it("clearing the PIN turns the check off again", async () => {
    const event = await makeEvent(`PIN clear ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "2468" });
    await updateEventSettings(event.id, { doorPin: null });
    const guest = await confirmedGuest(event.id);
    const res = await checkInRoute(
      new NextRequest("http://localhost/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: newOperationId(),
          code: guest.entryCode,
          scannedAt: new Date().toISOString(),
          eventId: event.id,
        }),
      }),
    );
    expect(res.status).toBe(200);
  });
});

describe("attempt limit (B)", () => {
  it("the 60/min check-in limit answers 429 with a Retry-After", async () => {
    const event = await makeEvent(`Limit ${Date.now()}`);
    const guest = await confirmedGuest(event.id);
    let lastStatus = 200;
    let saw429 = false;
    for (let i = 0; i < 65; i++) {
      const res = await checkInRoute(
        new NextRequest("http://localhost/api/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operationId: newOperationId(),
            code: guest.entryCode,
            scannedAt: new Date().toISOString(),
            eventId: event.id,
          }),
        }),
      );
      lastStatus = res.status;
      if (res.status === 429) {
        saw429 = true;
        expect(res.headers.get("Retry-After")).toBeTruthy();
        break;
      }
    }
    expect(saw429).toBe(true);
    expect(lastStatus).toBe(429);
  });
});
