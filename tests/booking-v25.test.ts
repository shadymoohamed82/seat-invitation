/**
 * Booking rules (v2.5): A2 — a party confirms its full size or says
 * fewer are coming, and the dashboard counts people with a shortfall
 * list; A3 — meals count per seat; B — suggestions keep groups
 * together on round tables instead of piling everyone onto one long
 * table.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests, getGuestById, registerGeneralGuest } from "@/features/guests";
import {confirmBooking, declineInvitation, holdSeat, suggestSeating} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";
import {
  createEvent,
  eventStats,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { ensureVenues } from "@/features/seating";

await useTempDb();

async function bookParty(eventId: string, name: string, partySize: number, meal = "Meat") {
  const [guest] = await saveGuests(eventId, [{ name, partySize }]);
  const free = (await listSeats(eventId)).filter((s) => s.status === "FREE");
  for (let i = 0; i < partySize; i++) await holdSeat(guest.id, free[i].id);
  await confirmBooking(guest.id, meal, null);
  return guest;
}

describe("confirming fewer seats than the party (A2)", () => {
  it("refuses a short confirmation with PARTY_SHORTFALL", async () => {
    const event = await makeEvent(`Shortfall ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Big Family", partySize: 4 }]);
    const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, free[0].id);
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toThrow(BookingError);
    try {
      await confirmBooking(guest.id, "Meat", null);
    } catch (err) {
      expect((err as BookingError).code).toBe("PARTY_SHORTFALL");
    }
    // Nothing booked: the refusal is atomic.
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
  });

  it("a declared shortfall shrinks the party and confirms", async () => {
    const event = await makeEvent(`Shortfall ok ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Smaller Family", partySize: 4 }]);
    const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, free[0].id);
    const result = await confirmBooking(guest.id, "Meat", null, { partyComing: 1 });
    expect(result.seats).toHaveLength(1);
    expect((await getGuestById(guest.id))?.partySize).toBe(1);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
  });

  it("the dashboard counts PEOPLE and lists the shortfall", async () => {
    const event = await makeEvent(`People ${Date.now()}`);
    await bookParty(event.id, "Family Four", 4, "Meat");
    await bookParty(event.id, "Solo", 1, "Vegetarian");
    await saveGuests(event.id, [{ name: "Waiting Two", partySize: 2 }]);
    const [noShow] = await saveGuests(event.id, [{ name: "No Show", partySize: 3 }]);
    await declineInvitation(noShow.id);
    const s = await eventStats(event.id);
    // People, not groups: 4 + 1 + 2 + 3 = 10 invited.
    expect(s.invited).toBe(10);
    expect(s.confirmed).toBe(5);
    expect(s.pending).toBe(2);
    expect(s.declined).toBe(3);
    expect(s.shortfalls).toEqual([]);
  });
});

describe("meals per seat (A3)", () => {
  it("a 4-seat booking that chose Meat is Meat × 4, not × 1", async () => {
    const event = await makeEvent(`Meals ${Date.now()}`);
    await bookParty(event.id, "Family Four", 4, "Meat");
    const s = await eventStats(event.id);
    expect(s.meals).toEqual({ Meat: 4 });
  });
});

describe("unapproved general-link guests (B)", () => {
  it("do not count as invited until the host approves them", async () => {
    const event = await createEvent({
      name: `Approval ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "general",
      pickMode: "approval", // opt-in queue; instant is the default
    });
    await saveGuests(event.id, [{ name: "Host Guest", partySize: 2 }]);
    expect((await eventStats(event.id)).invited).toBe(2);
    // A general-link request: approved = 0.
    const general = await registerGeneralGuest(event.id, "Walk In");
    expect(general.approved).toBe(false);
    const s = await eventStats(event.id);
    expect(s.invited).toBe(2);
    expect(s.pendingApproval).toBe(1);
  });
});

describe("seating suggestions (B)", () => {
  it("does not put everyone on one long table", async () => {
    const event = await makeEvent(`Suggest ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "A One", partySize: 2 },
      { name: "A Two", partySize: 2 },
      { name: "A Three", partySize: 2 },
      { name: "A Four", partySize: 2 },
    ]);
    const suggestions = await suggestSeating(event.id);
    expect(suggestions).toHaveLength(4);
    const tables = new Set(suggestions.map((s) => s.tableLabel));
    // Round tables fill first; the long tables stay empty.
    expect([...tables].every((t) => t.startsWith("T-0"))).toBe(true);
    expect(suggestions.every((s) => s.tableLabel !== "T-09" && s.tableLabel !== "T-10")).toBe(true);
    // Best fit: the first parties share the fullest fitting tables.
    expect(tables.size).toBeLessThan(4);
  });

  it("keeps a group together on one table", async () => {
    const event = await makeEvent(`Suggest group ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Work A", partySize: 2, group: "Work" },
      { name: "Work B", partySize: 2, group: "Work" },
      { name: "Work C", partySize: 2, group: "Work" },
      { name: "Family A", partySize: 4, group: "Family" },
    ]);
    const suggestions = await suggestSeating(event.id);
    const workTables = new Set(
      suggestions.filter((s) => s.group === "Work").map((s) => s.tableLabel),
    );
    expect(workTables.size).toBe(1);
    const family = suggestions.find((s) => s.group === "Family");
    // The family sits together (4 seats on one table), even if that
    // table is the same one the Work group is filling.
    expect(family?.seatLabels).toHaveLength(4);
  });

  it("a party over 12 may use a long table", async () => {
    const event = await makeEvent(`Suggest big ${Date.now()}`);
    await saveGuests(event.id, [{ name: "Big Group", partySize: 14 }]);
    const suggestions = await suggestSeating(event.id);
    expect(suggestions).toHaveLength(1);
    expect(["T-09", "T-10"]).toContain(suggestions[0].tableLabel);
  });
});

describe("custom-question answers ride with the confirmation (A4)", () => {
  it("stores answers on the guest", async () => {
    const event = await makeEvent(`Answers ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Allergic", partySize: 1 }]);
    const free = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(guest.id, free[0].id);
    await confirmBooking(guest.id, "Meat", null, {
      answers: { "Any allergies?": "Peanuts" },
    });
    expect((await getGuestById(guest.id))?.answers).toEqual({ "Any allergies?": "Peanuts" });
  });
});
