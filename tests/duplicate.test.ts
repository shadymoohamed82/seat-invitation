/**
 * Duplicate an event (v1.4).
 *
 * The copy must take the setup (venue, theme, meals EN+AR, invitation
 * text, questions, link mode, seat cap) and — only when asked — the
 * guest list as names only. It must NEVER take bookings, holds,
 * check-ins, guest statuses, invitation tokens, entry codes, the host
 * secret, the old date or the old name. And a copy can never go live
 * without a new name and date: the service refuses an empty name or
 * an unreadable date.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  createEvent,
  eventStats,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { duplicateEvent } from "@/features/events";
import { getHostSecretHash, provisionHostSecret } from "@/lib/host-auth";
import { getVenue } from "@/features/seating";
import { listGuests, saveGuests } from "@/features/guests";
import { assignSeatToGuest } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { newOperationId } from "@/lib/tokens";
import { eventState } from "@/lib/types";

await useTempDb();

async function makeFinishedEvent(name: string) {
  const event = await createEvent({
    name,
    date: "2025-03-12T19:00:00", // in the past — a finished event
    venueId: "grand-hall",
    linkMode: "general",
    inviteText: "Welcome to our dinner!",
  });
  // Setup the host later changes in Settings — the copy must take it.
  await updateEventSettings(event.id, {
    generalOpen: false,
    seatCap: 150,
    customQuestions: ["Any food allergies?"],
    themeOverride: (await getVenue("metropolitan-ballroom"))!.theme,
    mealOptions: ["Meat", "Vegetarian", "Fish"],
    mealOptionsAr: ["لحوم", "نباتي", "سمك"],
  });
  return (await getEvent(event.id))!;
}

describe("duplicateEvent", () => {
  it("copies the setup, never the old name or date", async () => {
    const source = await makeFinishedEvent(`Source ${Date.now()}`);
    const { event } = await duplicateEvent(source.id, {
      name: "Annual Dinner 2028",
      date: "2028-03-12T19:00:00",
    });
    expect(event.id).not.toBe(source.id);
    expect(event.name).toBe("Annual Dinner 2028");
    expect(event.date).toBe("2028-03-12T19:00:00");
    expect(event.venueId).toBe(source.venueId);
    expect(event.linkMode).toBe("general");
    expect(event.generalOpen).toBe(false);
    expect(event.seatCap).toBe(150);
    expect(event.mealOptions).toEqual(["Meat", "Vegetarian", "Fish"]);
    expect(event.mealOptionsAr).toEqual(["لحوم", "نباتي", "سمك"]);
    expect(event.inviteText).toBe("Welcome to our dinner!");
    expect(event.customQuestions).toEqual(["Any food allergies?"]);
    expect(event.themeOverride).toEqual((await getVenue("metropolitan-ballroom"))!.theme);
  });

  it("carries pickMode, autoApproveClean and approvalExpectation (Phase 4, O3 — D6)", async () => {
    const source = await makeFinishedEvent(`D6 ${Date.now()}`);
    await updateEventSettings(source.id, {
      pickMode: "approval",
      autoApproveClean: true,
      approvalExpectation: "Approve clean picks automatically.",
    });
    const { event } = await duplicateEvent(source.id, {
      name: "Copy D6",
      date: "2028-03-12T19:00:00",
    });
    expect(event.pickMode).toBe("approval");
    expect(event.autoApproveClean).toBe(true);
    expect(event.approvalExpectation).toBe("Approve clean picks automatically.");
  });

  it("carries the approval defaults, never inventing a stricter rule", async () => {
    const source = await makeFinishedEvent(`D6-defaults ${Date.now()}`);
    // The source was never touched in Settings: instant, no
    // auto-approve, no expectation. The copy must read the same —
    // not a stricter rule the host never set.
    expect(source.pickMode).toBe("instant");
    expect(source.autoApproveClean).toBe(false);
    expect(source.approvalExpectation).toBeNull();
    const { event } = await duplicateEvent(source.id, {
      name: "Copy D6 defaults",
      date: "2028-03-12T19:00:00",
    });
    expect(event.pickMode).toBe("instant");
    expect(event.autoApproveClean).toBe(false);
    expect(event.approvalExpectation).toBeNull();
  });

  it("generates a fresh host secret — the old link stays with the old event", async () => {
    const source = await makeFinishedEvent(`Secret ${Date.now()}`);
    // A real event has a host link (creation provisions one); give the
    // source one so the copy can be compared against it.
    await provisionHostSecret(source.id);
    const { event, hostSecret } = await duplicateEvent(source.id, {
      name: "Copy",
      date: "2028-03-12T19:00:00",
    });
    expect(hostSecret).toBeTruthy();
    const oldHash = await getHostSecretHash(source.id);
    const newHash = await getHostSecretHash(event.id);
    expect(oldHash).toBeTruthy();
    expect(newHash).toBeTruthy();
    expect(newHash).not.toBe(oldHash);
  });

  it("with the guest list: names only — fresh tokens, fresh codes, nobody booked or checked in", async () => {
    const source = await makeFinishedEvent(`Guests ${Date.now()}`);
    const [arrived, booked, plain] = await saveGuests(source.id, [
      { name: "Arrived Guest", partySize: 2 },
      { name: "Booked Guest", partySize: 1 },
      { name: "Plain Guest", partySize: 3 },
    ]);
    const seats = await listSeats(source.id);
    await assignSeatToGuest(source.id, arrived.id, seats[0].id);
    await assignSeatToGuest(source.id, booked.id, seats[1].id);
    await checkIn({
      operationId: newOperationId(),
      code: arrived.entryCode!,
      scannedAt: "2025-03-12T19:30:00.000Z",
    });
    expect(await getEvent(source.id)).toBeTruthy();
    // v2.5 (A2/A6): attendance counts PEOPLE by seats — the arrived
    // guest holds 1 assigned seat, so 1 person has arrived (not a
    // group of 1, and not 2 — their party of 2 only booked 1 seat).
    expect((await eventStats(source.id)).arrived).toBe(1);

    const { event } = await duplicateEvent(source.id, {
      name: "Copy with guests",
      date: "2028-03-12T19:00:00",
      withGuests: true,
    });
    const copied = await listGuests(event.id);
    expect(copied).toHaveLength(3);
    expect(copied.map((g) => g.name).sort()).toEqual(
      ["Arrived Guest", "Booked Guest", "Plain Guest"].sort(),
    );
    expect(copied.map((g) => g.partySize).sort()).toEqual([1, 2, 3]);
    for (const g of copied) {
      // Fresh identity, no carried-over state.
      expect(g.status).toBe("INVITED");
      expect(g.checkedInAt).toBeNull();
      expect(g.seats).toEqual([]);
      expect(g.meal).toBeNull();
    }
    const sourceGuests = await listGuests(source.id);
    const sourceTokens = new Set(sourceGuests.map((g) => g.token));
    const sourceCodes = new Set(sourceGuests.map((g) => g.entryCode));
    for (const g of copied) {
      expect(sourceTokens.has(g.token)).toBe(false);
      expect(sourceCodes.has(g.entryCode)).toBe(false);
    }
    // No bookings, no holds, no check-ins on the copy.
    expect((await listSeats(event.id)).every((s) => s.status === "FREE")).toBe(true);
    expect((await eventStats(event.id)).arrived).toBe(0);
    expect((await eventStats(event.id)).confirmed).toBe(0);
  });

  it("without the guest list: the copy starts empty", async () => {
    const source = await makeFinishedEvent(`Empty ${Date.now()}`);
    await saveGuests(source.id, [{ name: "Someone", partySize: 1 }]);
    const { event } = await duplicateEvent(source.id, {
      name: "Copy empty",
      date: "2028-03-12T19:00:00",
    });
    expect(await listGuests(event.id)).toHaveLength(0);
  });

  it("refuses a copy with no new name or no readable new date", async () => {
    const source = await makeEvent(`NoLive ${Date.now()}`);
    await expect(duplicateEvent(source.id, { name: "   ", date: "2028-03-12T19:00:00" }),).rejects.toThrow("Name is required");
    await expect(duplicateEvent(source.id, { name: "Copy", date: "" }),).rejects.toThrow();
    await expect(duplicateEvent(source.id, { name: "Copy", date: "2028-02-30T19:00" }),).rejects.toThrow();
    // A past date would make the copy "finished" on arrival — the
    // review step exists to prevent exactly that.
    await expect(duplicateEvent(source.id, { name: "Copy", date: "2025-03-12T19:00:00" }),).rejects.toThrow("That date is in the past.");
  });

  it("refuses an unknown source event", async () => {
    await expect(duplicateEvent("no-such-event", { name: "Copy", date: "2028-03-12T19:00:00" }),).rejects.toThrow("Event not found");
  });
});

describe("event state (derived from the date)", () => {
  it("a past event is finished, a future one is upcoming", async () => {
    expect(eventState({ date: "2025-03-12T19:00:00" })).toBe("finished");
    expect(eventState({ date: "2028-03-12T19:00:00" })).toBe("upcoming");
  });
});
