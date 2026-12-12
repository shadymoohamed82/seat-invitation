/**
 * v2.7 — control dial (pick_mode instant vs approval) + door-tool
 * fields (approval expectation, general-link open count).
 *
 * Instant mode is unchanged: a hold takes the seat. Approval mode:
 * a hold creates a request (202 HOLD_PENDING), the host approves or
 * denies it from the queue, and approving performs the real hold.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  getEvent,
  recordGeneralLinkOpen,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { saveGuests } from "@/features/guests";
import {assignSeatToGuest, holdSeat} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import {
  createHoldRequest,
  decideHoldRequest,
  getHoldRequest,
  listHoldRequests,
} from "@/features/guests";

await useTempDb();

async function approvalEvent() {
  const event = await makeEvent(`Dial ${Date.now()}-${Math.random()}`);
  await updateEventSettings(event.id, { pickMode: "approval" });
  expect((await getEvent(event.id))?.pickMode).toBe("approval");
  const [guest] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
  const seat = (await listSeats(event.id))[0];
  return { event, guest, seat };
}

describe("control dial", () => {
  it("instant mode is the default and pickMode persists through settings", async () => {
    const event = await makeEvent(`Dial Default ${Date.now()}`);
    expect((await getEvent(event.id))?.pickMode).toBe("instant");
    await updateEventSettings(event.id, { pickMode: "approval" });
    expect((await getEvent(event.id))?.pickMode).toBe("approval");
    await expect(updateEventSettings(event.id, { pickMode: "sometimes" as never }),).rejects.toThrow(/instant or approval/);
  });

  it("in approval mode a hold request is created, listed, and approved into a real hold", async () => {
    const { event, guest, seat } = await approvalEvent();
    const req = await createHoldRequest(guest.id, seat.id);
    expect(req.status).toBe("pending");
    expect(req.guestName).toBe("Dana");
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(1);
    // The seat is NOT held yet — anyone else could still take it.
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
    const decided = await decideHoldRequest(event.id, req.id, true);
    expect(decided.request.status).toBe("approved");
    expect(decided.holdExpiresAt).toBeDefined();
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("HELD");
    expect((await getHoldRequest(event.id, req.id))?.status).toBe("approved");
  });

  it("denying a request ends it and leaves the seat free", async () => {
    const { event, guest, seat } = await approvalEvent();
    const req = await createHoldRequest(guest.id, seat.id);
    const decided = await decideHoldRequest(event.id, req.id, false);
    expect(decided.request.status).toBe("denied");
    expect((await listSeats(event.id)).find((s) => s.id === seat.id)?.status).toBe("FREE");
    expect(await listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("approving after the seat was taken marks the request denied with the reason", async () => {
    const { event, guest, seat } = await approvalEvent();
    const req = await createHoldRequest(guest.id, seat.id);
    // Another guest takes the seat instantly via the host assign path.
    const [other] = await saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    // Host-assign bypasses pick_mode (it is a host action, not a guest pick).
    await assignSeatToGuest(event.id, other.id, seat.id);
    await expect(decideHoldRequest(event.id, req.id, true)).rejects.toThrow(BookingError);
    expect((await getHoldRequest(event.id, req.id))?.status).toBe("denied");
  });

  it("a second request for the same seat by the same guest is refused while one waits", async () => {
    const { event, guest, seat } = await approvalEvent();
    await createHoldRequest(guest.id, seat.id);
    await expect(createHoldRequest(guest.id, seat.id)).rejects.toThrow(/still waiting for approval/);
  });

  it("createHoldRequest refuses in instant mode (no request is ever needed there)", async () => {
    const event = await makeEvent(`Dial Instant ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = (await listSeats(event.id))[0];
    await expect(createHoldRequest(guest.id, seat.id)).rejects.toThrow(/instantly/);
    // And the plain hold still works in instant mode.
    expect((await holdSeat(guest.id, seat.id)).seat.status).toBe("HELD");
  });

  it("a decided request cannot be decided again", async () => {
    const { event, guest, seat } = await approvalEvent();
    const req = await createHoldRequest(guest.id, seat.id);
    await decideHoldRequest(event.id, req.id, false);
    await expect(decideHoldRequest(event.id, req.id, true)).rejects.toThrow(/already decided/);
  });
});

describe("door-tool fields", () => {
  it("approval expectation persists and reads back in the event", async () => {
    const event = await makeEvent(`Expectation ${Date.now()}`);
    expect((await getEvent(event.id))?.approvalExpectation).toBe(null);
    await updateEventSettings(event.id, { approvalExpectation: "We approve invitations every evening." });
    expect((await getEvent(event.id))?.approvalExpectation).toBe("We approve invitations every evening.");
    await updateEventSettings(event.id, { approvalExpectation: null });
    expect((await getEvent(event.id))?.approvalExpectation).toBe(null);
  });

  it("general-link opens count loads, starting at zero", async () => {
    const event = await makeEvent(`Opens ${Date.now()}`);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(0);
    expect(await recordGeneralLinkOpen(event.id)).toBe(1);
    expect(await recordGeneralLinkOpen(event.id)).toBe(2);
    expect((await getEvent(event.id))?.generalLinkOpens).toBe(2);
  });
});
