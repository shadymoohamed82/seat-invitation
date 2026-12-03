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
import { getEvent, listSeats, recordGeneralLinkOpen, updateEventSettings } from "@/lib/events";
import { saveGuests } from "@/lib/guests";
import { BookingError, assignSeatToGuest, holdSeat } from "@/lib/booking";
import {
  createHoldRequest,
  decideHoldRequest,
  getHoldRequest,
  listHoldRequests,
} from "@/lib/hold-requests";

useTempDb();

function approvalEvent() {
  const event = makeEvent(`Dial ${Date.now()}-${Math.random()}`);
  updateEventSettings(event.id, { pickMode: "approval" });
  expect(getEvent(event.id)?.pickMode).toBe("approval");
  const [guest] = saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
  const seat = listSeats(event.id)[0];
  return { event, guest, seat };
}

describe("control dial", () => {
  it("instant mode is the default and pickMode persists through settings", () => {
    const event = makeEvent(`Dial Default ${Date.now()}`);
    expect(getEvent(event.id)?.pickMode).toBe("instant");
    updateEventSettings(event.id, { pickMode: "approval" });
    expect(getEvent(event.id)?.pickMode).toBe("approval");
    expect(() =>
      updateEventSettings(event.id, { pickMode: "sometimes" as never }),
    ).toThrow(/instant or approval/);
  });

  it("in approval mode a hold request is created, listed, and approved into a real hold", () => {
    const { event, guest, seat } = approvalEvent();
    const req = createHoldRequest(guest.id, seat.id);
    expect(req.status).toBe("pending");
    expect(req.guestName).toBe("Dana");
    expect(listHoldRequests(event.id, "pending")).toHaveLength(1);
    // The seat is NOT held yet — anyone else could still take it.
    expect(listSeats(event.id).find((s) => s.id === seat.id)?.status).toBe("FREE");
    const decided = decideHoldRequest(event.id, req.id, true);
    expect(decided.request.status).toBe("approved");
    expect(decided.holdExpiresAt).toBeDefined();
    expect(listSeats(event.id).find((s) => s.id === seat.id)?.status).toBe("HELD");
    expect(getHoldRequest(event.id, req.id)?.status).toBe("approved");
  });

  it("denying a request ends it and leaves the seat free", () => {
    const { event, guest, seat } = approvalEvent();
    const req = createHoldRequest(guest.id, seat.id);
    const decided = decideHoldRequest(event.id, req.id, false);
    expect(decided.request.status).toBe("denied");
    expect(listSeats(event.id).find((s) => s.id === seat.id)?.status).toBe("FREE");
    expect(listHoldRequests(event.id, "pending")).toHaveLength(0);
  });

  it("approving after the seat was taken marks the request denied with the reason", () => {
    const { event, guest, seat } = approvalEvent();
    const req = createHoldRequest(guest.id, seat.id);
    // Another guest takes the seat instantly via the host assign path.
    const [other] = saveGuests(event.id, [{ name: "Omar", partySize: 1 }]);
    // Host-assign bypasses pick_mode (it is a host action, not a guest pick).
    assignSeatToGuest(event.id, other.id, seat.id);
    expect(() => decideHoldRequest(event.id, req.id, true)).toThrow(BookingError);
    expect(getHoldRequest(event.id, req.id)?.status).toBe("denied");
  });

  it("a second request for the same seat by the same guest is refused while one waits", () => {
    const { event, guest, seat } = approvalEvent();
    createHoldRequest(guest.id, seat.id);
    expect(() => createHoldRequest(guest.id, seat.id)).toThrow(/still waiting for approval/);
  });

  it("createHoldRequest refuses in instant mode (no request is ever needed there)", () => {
    const event = makeEvent(`Dial Instant ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Dana", partySize: 1 }]);
    const seat = listSeats(event.id)[0];
    expect(() => createHoldRequest(guest.id, seat.id)).toThrow(/instantly/);
    // And the plain hold still works in instant mode.
    expect(holdSeat(guest.id, seat.id).seat.status).toBe("HELD");
  });

  it("a decided request cannot be decided again", () => {
    const { event, guest, seat } = approvalEvent();
    const req = createHoldRequest(guest.id, seat.id);
    decideHoldRequest(event.id, req.id, false);
    expect(() => decideHoldRequest(event.id, req.id, true)).toThrow(/already decided/);
  });
});

describe("door-tool fields", () => {
  it("approval expectation persists and reads back in the event", () => {
    const event = makeEvent(`Expectation ${Date.now()}`);
    expect(getEvent(event.id)?.approvalExpectation).toBe(null);
    updateEventSettings(event.id, { approvalExpectation: "We approve invitations every evening." });
    expect(getEvent(event.id)?.approvalExpectation).toBe("We approve invitations every evening.");
    updateEventSettings(event.id, { approvalExpectation: null });
    expect(getEvent(event.id)?.approvalExpectation).toBe(null);
  });

  it("general-link opens count loads, starting at zero", () => {
    const event = makeEvent(`Opens ${Date.now()}`);
    expect(getEvent(event.id)?.generalLinkOpens).toBe(0);
    expect(recordGeneralLinkOpen(event.id)).toBe(1);
    expect(recordGeneralLinkOpen(event.id)).toBe(2);
    expect(getEvent(event.id)?.generalLinkOpens).toBe(2);
  });
});
