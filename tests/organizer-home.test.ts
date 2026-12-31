/**
 * Organizer Home (Phase 4, O2 — Direction 1).
 *
 * The rule this file pins (proposal §2a, §7 "Home"):
 *
 *   - a signed-in host sees ONLY the events they own — with a
 *     second account's event present, and an unowned secret-link
 *     event present (the caller even HOLDS its secret: the home
 *     takes no secret input, so ?host= can never expand the list).
 *   - the demo is NEVER in organizer history or counts (it is the
 *     public front door, not an owned event), even though
 *     listVisibleEvents returns it for a signed-in account.
 *   - past events are listed, with the Finished chip, most recent
 *     first; upcoming soonest first; tonight is an upcoming event
 *     whose date is today.
 *   - counts (confirmed, arrived) are shown only when freshly
 *     loaded: a second call after more guests confirm shows the new
 *     numbers (no cache), and a stats read that throws leaves that
 *     card count-less (date/status only) instead of faking a number.
 *   - "Needs you" aggregates approvals waiting, non-responders and
 *     the numbers deadline across upcoming events only, each item
 *     naming its event.
 *   - a seatless (no-hall) event lists fine, with a null venue.
 *
 * "Anonymous sees demo only" is pinned at the route level by the
 * existing tests/event-list-privacy.test.ts (GET /api/events) — the
 * home itself shows an anonymous visitor no list at all, only the
 * sign-in / claim path, so there is no anonymous home list to test
 * here.
 *
 * Runs on the temp SQLite DB from tests/setup.ts (useTempDb), never
 * on live.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb } from "@/lib/db";
import { useTempDb } from "./setup";
import {
  createEventWithHostSecret,
  eventStats,
  listVisibleEvents,
} from "@/features/events";
import { listSeats } from "@/features/seating";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "@/features/events";
import { getGuestById, registerGeneralGuest, saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import {
  assembleOrganizerHome,
  formatHomeNeed,
  getOrganizerHome,
  homeEventState,
} from "@/app/home/organizer-home";
import { getDict } from "@/lib/i18n";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";

describe("homeEventState", () => {
  const now = new Date("2027-03-12T12:00:00");
  it("an event today, later, is tonight", () => {
    expect(homeEventState({ date: "2027-03-12T19:00:00" }, now)).toBe("tonight");
  });
  it("an event tomorrow is upcoming, not tonight", () => {
    expect(homeEventState({ date: "2027-03-13T19:00:00" }, now)).toBe("upcoming");
  });
  it("an event earlier today is still tonight — the boundary is the venue date (Wave 2 Slice 4)", () => {
    expect(homeEventState({ date: "2027-03-12T09:00:00" }, now)).toBe("tonight");
  });
  it("a past event is finished", () => {
    expect(homeEventState({ date: "2020-01-10T19:00:00" }, now)).toBe("finished");
  });
  it("an unreadable date reads upcoming — never silently archived", () => {
    expect(homeEventState({ date: "not-a-date" }, now)).toBe("upcoming");
  });
});

describe("formatHomeNeed", () => {
  it("formats each kind in the current language", () => {
    const dict = getDict("en");
    expect(
      formatHomeNeed(
        { kind: "approvals", eventId: "e1", eventName: "Dinner", count: 3 },
        dict,
        "en",
      ),
    ).toBe("3 people waiting for approval");
    expect(
      formatHomeNeed(
        { kind: "nonResponders", eventId: "e1", eventName: "Dinner", count: 5 },
        dict,
        "en",
      ),
    ).toBe("5 people haven't replied");
    expect(
      formatHomeNeed(
        { kind: "deadline", eventId: "e1", eventName: "Dinner", date: "2027-03-01T19:00:00" },
        dict,
        "en",
      ),
    ).toContain("Meal numbers due");
  });
});

describe("getOrganizerHome — scoping, ordering, honest counts", () => {
  let accountAId: string;
  let accountBId: string;
  let tonightId: string;
  let eventA1Id: string;
  let eventA2Id: string;
  let eventA4SeatlessId: string;
  let pastA3Id: string;
  let pastA5Id: string;
  let eventB1Id: string;
  let unownedId: string;
  // Guests on A1, kept for the freshness test.
  let seatIdsA1: string[];
  let guestCId: string;
  let guestBEntryCode: string;

  // Hook timeout: real work (two scrypt password hashes, demo seed,
  // seven events, guests + bookings + a check-in) legitimately
  // exceeds vitest's 10 s default hook timeout under full-suite
  // load — the same starvation the privacy tests note. 60 s is a
  // ceiling, not a target.
  beforeAll(async () => {
    await ensureDemoSeeded();
    const { account: accountA } = await createAccount("home-a@example.com", PASSWORD);
    const { account: accountB } = await createAccount("home-b@example.com", PASSWORD);
    accountAId = accountA.id;
    accountBId = accountB.id;

    // Tonight: one hour from now — in `upcoming` either way (a
    // midnight crossing would only move it to tomorrow's "upcoming",
    // never to `past`); the chip itself is pinned by the unit tests
    // above with a fixed `now`.
    const tonight = await createEventWithHostSecret({
      name: "Home — tonight",
      date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      venueId: "grand-hall",
    });
    tonightId = tonight.event.id;
    expect(await claimEvent(tonightId, accountAId)).toEqual({ outcome: "claimed" });

    // A1: the counts event — 4 guests, 2 confirmed, 1 arrived,
    // 1 general-link request waiting, a numbers deadline.
    const evA1 = await createEventWithHostSecret({
      name: "Home — A1 counts",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "general",
      pickMode: "approval", // the waiting general-link request below
      numbersDeadline: "2027-03-05T19:00:00",
    });
    eventA1Id = evA1.event.id;
    expect(await claimEvent(eventA1Id, accountAId)).toEqual({ outcome: "claimed" });
    const guestsA1 = await saveGuests(eventA1Id, [
      { name: "A", partySize: 1 },
      { name: "B", partySize: 1 },
      { name: "C", partySize: 1 },
      { name: "D", partySize: 1 },
    ]);
    const [a, b, c] = guestsA1;
    guestCId = c.id;
    guestBEntryCode = (await getGuestById(b.id))!.entryCode!;
    seatIdsA1 = (await listSeats(eventA1Id)).map((s) => s.id);
    await holdSeat(a.id, seatIdsA1[0]);
    await confirmBooking(a.id, "Meat dish", null);
    await holdSeat(b.id, seatIdsA1[1]);
    await confirmBooking(b.id, "Meat dish", null);
    await checkIn({
      code: (await getGuestById(a.id))!.entryCode!,
      operationId: `op-home-a-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const general = await registerGeneralGuest(eventA1Id, "Walk In");
    expect(general.approved).toBe(false);

    // A2: upcoming, deadline, no guests.
    const evA2 = await createEventWithHostSecret({
      name: "Home — A2 deadline",
      date: "2027-04-15T19:00:00",
      venueId: "grand-hall",
      numbersDeadline: "2027-04-01T19:00:00",
    });
    eventA2Id = evA2.event.id;
    expect(await claimEvent(eventA2Id, accountAId)).toEqual({ outcome: "claimed" });

    // A4: seatless (no hall) upcoming event.
    const evA4 = await createEventWithHostSecret({
      name: "Home — A4 seatless",
      date: "2027-05-20T19:00:00",
      venueId: null,
    });
    eventA4SeatlessId = evA4.event.id;
    expect(await claimEvent(eventA4SeatlessId, accountAId)).toEqual({
      outcome: "claimed",
    });

    // Past events, owned by A: most recent first in `past`.
    const evA3 = await createEventWithHostSecret({
      name: "Home — A3 past",
      date: "2020-01-10T19:00:00",
      venueId: "grand-hall",
    });
    pastA3Id = evA3.event.id;
    expect(await claimEvent(pastA3Id, accountAId)).toEqual({ outcome: "claimed" });
    const evA5 = await createEventWithHostSecret({
      name: "Home — A5 older past",
      date: "2019-05-01T19:00:00",
      venueId: "grand-hall",
    });
    pastA5Id = evA5.event.id;
    expect(await claimEvent(pastA5Id, accountAId)).toEqual({ outcome: "claimed" });

    // B's event — must never appear for A.
    const evB1 = await createEventWithHostSecret({
      name: "Home — B1 foreign",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    eventB1Id = evB1.event.id;
    expect(await claimEvent(eventB1Id, accountBId)).toEqual({ outcome: "claimed" });

    // Unowned secret-link event — the caller HOLDS its secret, and
    // it still must never appear: the home takes no secret input.
    const evU = await createEventWithHostSecret({
      name: "Home — unowned secret-link",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    unownedId = evU.event.id;
    expect(evU.hostSecret.length).toBeGreaterThan(10);
  }, 60_000);

  afterAll(async () => {
    await closeDb();
  });

  it("account A sees only A's events — never the demo, B's, or the unowned event", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    const ids = [...home.upcoming, ...home.past].map((e) => e.id);
    expect(ids).toContain(tonightId);
    expect(ids).toContain(eventA1Id);
    expect(ids).toContain(eventA2Id);
    expect(ids).toContain(eventA4SeatlessId);
    expect(ids).toContain(pastA3Id);
    expect(ids).toContain(pastA5Id);
    expect(ids).not.toContain(DEMO_EVENT_ID);
    expect(ids).not.toContain(eventB1Id);
    expect(ids).not.toContain(unownedId);
  });

  it("account B sees only B's event — never A's, the demo, or the unowned event", async () => {
    const home = await getOrganizerHome(accountBId, "en");
    const ids = [...home.upcoming, ...home.past].map((e) => e.id);
    expect(ids).toEqual([eventB1Id]);
  });

  it("upcoming is soonest first, past is most recent first", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    expect(home.upcoming.map((e) => e.id)).toEqual([
      tonightId,
      eventA1Id,
      eventA2Id,
      eventA4SeatlessId,
    ]);
    expect(home.past.map((e) => e.id)).toEqual([pastA3Id, pastA5Id]);
  });

  it("past events carry the Finished state", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    expect(home.past.every((e) => e.state === "finished")).toBe(true);
    expect(home.upcoming.every((e) => e.state !== "finished")).toBe(true);
  });

  it("counts are the fresh eventStats numbers — confirmed counts the arrived", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    const a1 = home.upcoming.find((e) => e.id === eventA1Id)!;
    // 2 confirmed seats (1 of them arrived) — confirmed counts
    // CONFIRMED + ARRIVED, the dashboard's own rule.
    expect(a1.counts).toEqual({ invited: 4, confirmed: 2, arrived: 1, pending: 2, declined: 0, pendingApproval: 1 });
    const a2 = home.upcoming.find((e) => e.id === eventA2Id)!;
    expect(a2.counts).toEqual({ invited: 0, confirmed: 0, arrived: 0, pending: 0, declined: 0, pendingApproval: 0 });
  });

  it("counts are re-loaded fresh on every call — never cached", async () => {
    const before = await getOrganizerHome(accountAId, "en");
    expect(
      before.upcoming.find((e) => e.id === eventA1Id)!.counts,
    ).toEqual({ invited: 4, confirmed: 2, arrived: 1, pending: 2, declined: 0, pendingApproval: 1 });
    // One more guest confirms, another checks in — the next open
    // must show the new numbers, not yesterday's.
    await holdSeat(guestCId, seatIdsA1[2]);
    await confirmBooking(guestCId, "Meat dish", null);
    await checkIn({
      code: guestBEntryCode,
      operationId: `op-home-b-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const after = await getOrganizerHome(accountAId, "en");
    expect(after.upcoming.find((e) => e.id === eventA1Id)!.counts).toEqual({
      invited: 4,
      confirmed: 3,
      arrived: 2,
      pending: 1,
      declined: 0,
      pendingApproval: 1,
    });
    // The direct read agrees — the home is not inventing numbers.
    const stats = await eventStats(eventA1Id);
    expect({ confirmed: stats.confirmed, arrived: stats.arrived }).toEqual({
      confirmed: 3,
      arrived: 2,
    });
  });

  it("a seatless event lists with a null venue, and its counts still load", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    const a4 = home.upcoming.find((e) => e.id === eventA4SeatlessId)!;
    expect(a4.venueName).toBeNull();
    expect(a4.counts).toEqual({ invited: 0, confirmed: 0, arrived: 0, pending: 0, declined: 0, pendingApproval: 0 });
  });

  it("venue names resolve in the current language", async () => {
    const homeEn = await getOrganizerHome(accountAId, "en");
    expect(
      homeEn.upcoming.find((e) => e.id === eventA1Id)!.venueName,
    ).toBe("The Grand Hall");
    const homeAr = await getOrganizerHome(accountAId, "ar");
    expect(
      homeAr.upcoming.find((e) => e.id === eventA1Id)!.venueName,
    ).toBe("القاعة الكبرى");
  });

  it("needs-you aggregates approvals, non-responders and deadlines across upcoming events only", async () => {
    const home = await getOrganizerHome(accountAId, "en");
    // A1: 1 approval waiting + non-responders + deadline; A2:
    // deadline. Tonight / A4 / past events: nothing.
    const kinds = home.needs.map((n) => `${n.eventId}:${n.kind}`);
    expect(kinds).toEqual([
      `${eventA1Id}:approvals`,
      `${eventA1Id}:nonResponders`,
      `${eventA1Id}:deadline`,
      `${eventA2Id}:deadline`,
    ]);
    // The counts follow the CURRENT state — compared against a live
    // read, not a hardcoded number, so this test holds whatever the
    // freshness test above did or did not do first.
    const live = await eventStats(eventA1Id);
    expect(
      home.needs.find((n) => n.kind === "approvals")!.count,
    ).toBe(live.pendingApproval);
    expect(
      home.needs.find((n) => n.kind === "nonResponders")!.count,
    ).toBe(live.pending);
    expect(home.needs.every((n) => n.eventId !== pastA3Id)).toBe(true);
  });

  it("an account with nothing pending gets an empty needs list", async () => {
    const home = await getOrganizerHome(accountBId, "en");
    expect(home.needs).toEqual([]);
  });

  it("a stats read that throws leaves that card count-less — never a faked number", async () => {
    // A fresh account with one upcoming event (deadline set) and the
    // demo alongside it: the demo is filtered before the loader, so
    // the throwing loader is only ever called for the owned event.
    const { account } = await createAccount("home-fallback@example.com", PASSWORD);
    const ev = await createEventWithHostSecret({
      name: "Home — fallback",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      numbersDeadline: "2027-03-01T19:00:00",
    });
    await claimEvent(ev.event.id, account.id);
    const owned = await listVisibleEvents(account.id);
    const failingId = ev.event.id;
    const home = await assembleOrganizerHome(
      owned,
      new Map([["grand-hall", "The Grand Hall"]]),
      async (eventId) => {
        if (eventId === failingId) throw new Error("stats unavailable");
        const s = await eventStats(eventId);
        return {
          confirmed: s.confirmed,
          arrived: s.arrived,
          pendingApproval: s.pendingApproval,
          pending: s.pending,
        };
      },
    );
    const card = home.upcoming.find((e) => e.id === failingId)!;
    // No faked number: date/status only.
    expect(card.counts).toBeNull();
    expect(card.state).toBe("upcoming");
    // The stats-based items are skipped (unknown, not zero) — but
    // the deadline item comes from the event row and survives.
    expect(home.needs.map((n) => n.kind)).toEqual(["deadline"]);
    expect(home.needs[0]!.eventId).toBe(failingId);
  });
});
