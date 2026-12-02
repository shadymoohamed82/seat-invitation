/**
 * Guest removal + CSV export (v2.5, B + A13): removing a guest asks
 * first (route-level), their link answers 410 "removed by the host",
 * and the host can undo the removal from the dashboard.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import {
  getDeletedGuestByToken,
  getGuestById,
  removeGuest,
  restoreGuest,
  saveGuests,
} from "@/lib/guests";
import { confirmBooking, holdSeat } from "@/lib/booking";
import { buildGuestCsv, listSeats } from "@/lib/events";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";

useTempDb();

describe("remove + restore a guest", () => {
  it("writes a tombstone: the removed guest's link answers 410", async () => {
    const event = makeEvent(`Remove ${Date.now()}`);
    const [guest] = saveGuests(event.id, [
      { name: "Removed One", partySize: 2, phone: "+201001234567", group: "Work" },
    ]);
    const token = guest.token!;
    removeGuest(guest.id);
    expect(getGuestById(guest.id)).toBeUndefined();
    expect(getDeletedGuestByToken(token)?.guestName).toBe("Removed One");
    const res = await inviteRoute(new NextRequest(`http://localhost/api/invite/${token}`), {
      params: Promise.resolve({ token }),
    });
    expect(res.status).toBe(410);
    const data = await res.json();
    expect(data.code).toBe("GUEST_REMOVED");
    expect(data.guestName).toBe("Removed One");
  });

  it("undo restores the guest with their original link, but no seats", () => {
    const event = makeEvent(`Restore ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Undo Me", partySize: 2 }]);
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    holdSeat(guest.id, seats[0].id);
    holdSeat(guest.id, seats[1].id);
    confirmBooking(guest.id, "Meat", null);
    removeGuest(guest.id);
    expect(restoreGuest(guest.id)).toBe(true);
    const restored = getGuestById(guest.id);
    expect(restored?.status).toBe("INVITED");
    expect(restored?.token).toBe(guest.token);
    expect(restored?.entryCode).toBe(guest.entryCode);
    // The seats were released by the removal and stay released.
    expect(listSeats(event.id).find((s) => s.id === seats[0].id)?.status).toBe("FREE");
    expect(restoreGuest(guest.id)).toBe(false);
  });

  it("removing a guest who never existed is a no-op, not a crash", () => {
    expect(() => removeGuest("no-such-guest")).not.toThrow();
  });
});

describe("CSV export (A13)", () => {
  it("lists guests with party size, status, phone, group, meal and seats", () => {
    const event = makeEvent(`CSV ${Date.now()}`);
    const [guest] = saveGuests(event.id, [
      { name: "CSV Guest", partySize: 2, phone: "+201001234567", group: "Work" },
    ]);
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    holdSeat(guest.id, seats[0].id);
    holdSeat(guest.id, seats[1].id);
    confirmBooking(guest.id, "Meat", "No nuts, please");
    const csv = buildGuestCsv(event.id);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(
      "Name,Party size,Status,Phone,Group,Meal,Seats,Note,Answers,Entry code,Checked in at",
    );
    expect(lines[1]).toContain("CSV Guest");
    expect(lines[1]).toContain("2,CONFIRMED,+201001234567,Work,Meat");
    expect(lines[1]).toContain("T-01 1; T-01 2");
    expect(lines[1]).toContain("No nuts, please");
  });

  it("includes the custom-question answers (v2.5.1: they were missing — only the note was exported)", () => {
    const event = makeEvent(`CSV answers ${Date.now()}`);
    const [guest] = saveGuests(event.id, [{ name: "Allergic Guest", partySize: 1 }]);
    const seats = listSeats(event.id).filter((s) => s.status === "FREE");
    holdSeat(guest.id, seats[0].id);
    confirmBooking(guest.id, "Meat", "Arriving late", {
      answers: { "Any allergies?": "Peanuts" },
    });
    const csv = buildGuestCsv(event.id);
    const lines = csv.split("\r\n");
    expect(lines[0]).toContain("Answers");
    expect(lines[1]).toContain("Any allergies?: Peanuts");
    expect(lines[1]).toContain("Arriving late");
  });

  it("quotes fields with commas", () => {
    const event = makeEvent(`CSV quote ${Date.now()}`);
    saveGuests(event.id, [{ name: "Guest, With Comma", partySize: 1 }]);
    const csv = buildGuestCsv(event.id);
    expect(csv).toContain('"Guest, With Comma"');
  });
});
