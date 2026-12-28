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
} from "@/features/guests";
import { confirmBooking, holdSeat } from "@/features/seating";
import { listSeats } from "@/features/seating";
import { buildGuestCsv } from "@/features/guests";
import { GET as inviteRoute } from "@/app/api/invite/[token]/route";

await useTempDb();

describe("remove + restore a guest", () => {
  it("writes a tombstone: the removed guest's link answers 410", async () => {
    const event = await makeEvent(`Remove ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Removed One", partySize: 2, phone: "+201001234567", group: "Work" },
    ]);
    const token = guest.token!;
    await removeGuest(guest.id);
    expect(await getGuestById(guest.id)).toBeUndefined();
    expect((await getDeletedGuestByToken(token))?.guestName).toBe("Removed One");
    const res = await inviteRoute(new NextRequest(`http://localhost/api/invite/${token}`), {
      params: Promise.resolve({ token }),
    });
    expect(res.status).toBe(410);
    const data = await res.json();
    expect(data.code).toBe("GUEST_REMOVED");
    expect(data.guestName).toBe("Removed One");
  });

  it("undo restores the guest with their original link, but no seats", async () => {
    const event = await makeEvent(`Restore ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Undo Me", partySize: 2 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    await confirmBooking(guest.id, "Meat", null);
    await removeGuest(guest.id);
    expect(await restoreGuest(guest.id, event.id)).toBe(true);
    const restored = await getGuestById(guest.id);
    expect(restored?.status).toBe("INVITED");
    expect(restored?.token).toBe(guest.token);
    expect(restored?.entryCode).toBe(guest.entryCode);
    // The seats were released by the removal and stay released.
    expect((await listSeats(event.id)).find((s) => s.id === seats[0].id)?.status).toBe("FREE");
    expect(await restoreGuest(guest.id, event.id)).toBe(false);
  });

  it("removing a guest who never existed is a no-op, not a crash", async () => {
    await removeGuest("no-such-guest");
  });
});

describe("CSV export (A13)", () => {
  it("lists guests with party size, status, phone, group, meal and seats", async () => {
    const event = await makeEvent(`CSV ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "CSV Guest", partySize: 2, phone: "+201001234567", group: "Work" },
    ]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, seats[0].id);
    await holdSeat(guest.id, seats[1].id);
    await confirmBooking(guest.id, "Meat", "No nuts, please");
    const csv = await buildGuestCsv(event.id);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toBe(
      "Name,Party size,Status,Phone,Group,Meal,Seats,Note,Answers,Entry code,Checked in at",
    );
    expect(lines[1]).toContain("CSV Guest");
    expect(lines[1]).toContain("2,CONFIRMED,+201001234567,Work,Meat");
    expect(lines[1]).toContain("T-01 1; T-01 2");
    expect(lines[1]).toContain("No nuts, please");
  });

  it("includes the custom-question answers (v2.5.1: they were missing — only the note was exported)", async () => {
    const event = await makeEvent(`CSV answers ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Allergic Guest", partySize: 1 }]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, seats[0].id);
    await confirmBooking(guest.id, "Meat", "Arriving late", {
      answers: { "Any allergies?": "Peanuts" },
    });
    const csv = await buildGuestCsv(event.id);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toContain("Answers");
    expect(lines[1]).toContain("Any allergies?: Peanuts");
    expect(lines[1]).toContain("Arriving late");
  });

  it("quotes fields with commas", async () => {
    const event = await makeEvent(`CSV quote ${Date.now()}`);
    await saveGuests(event.id, [{ name: "Guest, With Comma", partySize: 1 }]);
    const csv = await buildGuestCsv(event.id);
    expect(csv).toContain('"Guest, With Comma"');
  });
});
