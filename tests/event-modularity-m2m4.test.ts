/**
 * Event Modularity — M2–M4 proof tests (Phase 3).
 *
 * Creation (M2): a no-hall event is creatable through POST
 * /api/events (201, venue_id NULL, zero tables); hall creation is
 * unchanged; venueId + customVenue together is still 400;
 * mealOptions [] is accepted (creation + Settings PATCH); a past
 * date is still refused; presets fill their documented defaults and
 * re-picking a type never overwrites a hand-touched setting.
 *
 * Guest journey (M3): a seatless guest confirms with no hold and no
 * bookings (zero-seat path), with meal null when the event has no
 * meals; a seated guest still gets NO_VALID_HOLD without a hold; the
 * meal is still required (client gate) when meals exist; decline /
 * rejoin are unchanged; a meal-only change works on a seatless event.
 *
 * Check-in (M4): a seatless CONFIRMED guest checks in 200 with null
 * table/seat labels; a seated unconfirmed guest is still refused
 * NOT_CONFIRMED; manual + offline-outbox seatless paths work.
 *
 * Dashboard guard (§7.4): GET /api/events/[id] for a no-hall event
 * answers venue undefined + zero tables without throwing, and the
 * header renders with a null venue.
 *
 * Teardown deletes scratch events by exact ID (never a time cutoff).
 * No test data touches the live DB (temp DB via setup.ts).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/events/evt-guard",
  useSearchParams: () => new URLSearchParams(),
}));
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
Object.assign(globalThis, { React });
import { LanguageProvider } from "@/components/LanguageProvider";
import ConfirmStep from "@/components/invite/ConfirmStep";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import { dicts } from "@/lib/i18n";
import { useTempDb, makeEvent } from "./setup";
import {
  createEvent,
  createEventWithHostSecret,
  deleteEvent,
  getEvent,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { getGuestById, saveGuests } from "@/features/guests";
import {
  changeSeatAndMeal,
  confirmBooking,
  declineInvitation,
  holdSeat,
} from "@/features/seating";
import { checkIn, syncCheckIns } from "@/features/checkin";
import { listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { deriveStepFromPayload } from "@/lib/shared/invite-flow-logic";
import {
  applyEventTypePreset,
  DEFAULT_MEALS,
  EVENT_TYPE_PRESETS,
} from "@/lib/shared/new-event-presets";
import { buildCreateBody, validateInputs } from "@/lib/shared/new-event-derived";
import { POST as createRoute } from "@/app/api/events/route";
import {
  GET as getEventRoute,
  PATCH as patchEventRoute,
} from "@/app/api/events/[id]/route";
import { POST as confirmRoute } from "@/app/api/invite/[token]/confirm/route";
import { POST as rejoinRoute } from "@/app/api/invite/[token]/rejoin/route";
import type { Event, Guest } from "@/lib/types";

await useTempDb();

function futureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString();
}

function postCreate(body: Record<string, unknown>) {
  return createRoute(
    new NextRequest("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** A no-hall event, straight through the service (no HTTP). */
async function makeSeatlessEvent(
  name: string,
  opts?: { mealOptions?: string[]; eventType?: string },
): Promise<Event> {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    ...(opts?.mealOptions !== undefined ? { mealOptions: opts.mealOptions } : {}),
    ...(opts?.eventType ? { eventType: opts.eventType } : {}),
  });
}

async function postConfirm(token: string, body: Record<string, unknown>) {
  return confirmRoute(
    new NextRequest(`http://localhost/api/invite/${token}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ token }) },
  );
}

const THEME = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

function confirmStepHtml(opts: {
  event: Event;
  meal: string | null;
  hasSeating: boolean;
  heldCount: number;
}): string {
  const noop = () => {};
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: dicts.en,
      children: React.createElement(ConfirmStep, {
        event: opts.event,
        guest: {
          id: "g1",
          eventId: opts.event.id,
          name: "Proof Guest",
          partySize: 1,
          token: "tok",
          entryCode: "QW-XXXX-XX",
          status: "INVITED",
          meal: null,
          note: null,
          mode: "choose",
          isVip: false,
          source: "private",
          approved: true,
          reminderSentAt: null,
          checkedInAt: null,
        } as unknown as Guest,
        theme: THEME,
        seatsSummary: opts.hasSeating ? "T-06 · Seat 3" : "",
        holdExpiresAt: null,
        heldCount: opts.heldCount,
        tables: [],
        myHeldIds: new Set<string>(),
        focusTableLabel: null,
        meal: opts.meal,
        note: "",
        busy: false,
        notice: null,
        answers: {},
        partyComing: null,
        accessRequest: null,
        onAnswers: noop,
        onPartyComing: noop,
        onMeal: noop,
        onNote: noop,
        onAccessRequest: noop,
        onConfirm: noop,
        onChangeSeat: noop,
        onHoldExpired: noop,
        onDismissNotice: noop,
        hasSeating: opts.hasSeating,
      }),
    }),
  );
}

// ---------------------------------------------------------- M2: creation

describe("M2 — creation: no-hall choice + presets + optional meals", () => {
  it("creates a no-hall event: 201, venue_id NULL, zero tables, no customVenue", async () => {
    const res = await postCreate({ name: "Standing Reception", date: futureDate() });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.venueId).toBeNull();
    const stored = await getEvent(body.event.id);
    expect(stored?.venueId).toBeNull();
    expect(await listTablesWithSeats(body.event.id)).toEqual([]);
    await deleteEvent(body.event.id);
  });

  it("creates a no-hall wedding with no meals: eventType + mealOptions [] stored", async () => {
    const res = await postCreate({
      name: "Amina & Omar",
      date: futureDate(),
      eventType: "wedding",
      mealOptions: [],
      mealOptionsAr: [],
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    const stored = await getEvent(body.event.id);
    expect(stored?.eventType).toBe("wedding");
    expect(stored?.mealOptions).toEqual([]);
    expect(stored?.venueId).toBeNull();
    await deleteEvent(body.event.id);
  });

  it("hall creation is unchanged: venueId → tables, eventType stored", async () => {
    const res = await postCreate({
      name: "Seated Dinner",
      date: futureDate(),
      venueId: "grand-hall",
      eventType: "annual-dinner",
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.event.venueId).toBe("grand-hall");
    expect((await listTablesWithSeats(body.event.id)).length).toBeGreaterThan(0);
    expect((await getEvent(body.event.id))?.eventType).toBe("annual-dinner");
    await deleteEvent(body.event.id);
  });

  it("venueId + customVenue together is still 400", async () => {
    const res = await postCreate({
      name: "Both Halls",
      date: futureDate(),
      venueId: "grand-hall",
      customVenue: {
        name: "My Hall",
        layout: [{ label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 8 }],
        theme: THEME,
      },
    });
    expect(res.status).toBe(400);
  });

  it("mealOptions [] is accepted on a hall event too", async () => {
    const res = await postCreate({
      name: "No Meals Dinner",
      date: futureDate(),
      venueId: "grand-hall",
      mealOptions: [],
      mealOptionsAr: [],
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect((await getEvent(body.event.id))?.mealOptions).toEqual([]);
    await deleteEvent(body.event.id);
  });

  it("a past date is still refused", async () => {
    const res = await postCreate({ name: "Past", date: "2020-01-01T19:00:00" });
    expect(res.status).toBe(400);
  });

  it("omitted mealOptions still defaults to the two meals", async () => {
    const res = await postCreate({
      name: "Default Meals",
      date: futureDate(),
      venueId: "grand-hall",
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect((await getEvent(body.event.id))?.mealOptions).toEqual([
      "Meat dish",
      "Vegetarian dish",
    ]);
    await deleteEvent(body.event.id);
  });

  it("presets fill their documented defaults", () => {
    expect(EVENT_TYPE_PRESETS["annual-dinner"]).toEqual({
      hall: true,
      meals: true,
      linkMode: "private",
      pickMode: "instant",
      doorMode: "qr",
    });
    // Shady 2026-12-14 18:42: wedding = confirmation only + ONE
    // link + NO QR (name-list data, simple confirmation message).
    expect(EVENT_TYPE_PRESETS.wedding).toEqual({
      hall: false,
      meals: false,
      linkMode: "general",
      pickMode: "instant",
      doorMode: "name-list",
    });
    expect(EVENT_TYPE_PRESETS["standing-reception"]).toEqual({
      hall: false,
      meals: false,
      linkMode: "general",
      pickMode: "instant",
      doorMode: "name-list",
    });
    expect(EVENT_TYPE_PRESETS.conference).toEqual({
      hall: false,
      meals: false,
      linkMode: "private",
      pickMode: "instant",
      doorMode: "qr",
    });
    expect(EVENT_TYPE_PRESETS["open-house"]).toEqual({
      hall: false,
      meals: false,
      linkMode: "general",
      pickMode: "instant",
      doorMode: "name-list",
    });
    // Custom suggests nothing.
    expect(EVENT_TYPE_PRESETS.custom).toEqual({});
  });

  it("re-picking a type refills untouched fields and never overwrites touched ones", () => {
    const current = {
      noHall: false,
      meals: [{ en: "Fish", ar: "" }],
      linkMode: "private" as const,
      pickMode: "instant" as const,
      doorMode: "qr" as const,
    };
    // Wedding, nothing touched: no hall, no meals, ONE general
    // link, no QR (confirmation only).
    const filled = applyEventTypePreset("wedding", new Set(), {
      ...current, noHall: true, linkMode: "private", doorMode: "qr",
    });
    expect(filled.noHall).toBe(true);
    expect(filled.meals).toEqual([]);
    expect(filled.linkMode).toBe("general");
    expect(filled.doorMode).toBe("name-list");
    // The host hand-picked a hall and a custom menu first: those
    // stay exactly as left; the untouched modes still refill.
    const kept = applyEventTypePreset(
      "wedding",
      new Set(["hall", "meals"]),
      current,
    );
    expect(kept.noHall).toBe(false);
    expect(kept.meals).toEqual([{ en: "Fish", ar: "" }]);
    expect(kept.linkMode).toBe("general"); // untouched: one-link default applies
    expect(kept.doorMode).toBe("name-list"); // untouched: no-QR default applies
    // Standing reception clears the meals of an untouched menu.
    const cleared = applyEventTypePreset("standing-reception", new Set(), {
      ...current,
      meals: [...DEFAULT_MEALS],
    });
    expect(cleared.noHall).toBe(true);
    expect(cleared.meals).toEqual([]);
    // Custom changes nothing.
    expect(applyEventTypePreset("custom", new Set(), current)).toEqual(current);
  });

  it("buildCreateBody sends neither venueId nor customVenue when no-hall, and always sends eventType", () => {
    const body = buildCreateBody(
      {
        name: "Reception",
        date: "2999-01-01T19:00",
        linkMode: "general",
        pickMode: "instant",
        doorMode: "name-list",
        meals: [],
        inviteText: "",
        customActive: false,
        customVenueName: "",
        customSeats: 0,
        customLayout: null,
        customPhoto: null,
        customTheme: THEME,
        venueId: "grand-hall",
        signedIn: false,
        saveToAccount: false,
        lang: "en",
        noHall: true,
        eventType: "standing-reception",
      },
      dicts.en,
    );
    expect(body.venueId).toBeUndefined();
    expect(body.customVenue).toBeUndefined();
    expect(body.eventType).toBe("standing-reception");
    expect(body.mealOptions).toEqual([]);
  });

  it("validateInputs allows zero meals and still checks meal scripts", () => {
    const dict = dicts.en;
    expect(
      validateInputs(
        { name: "Gala", date: "2999-01-01T19:00", meals: [], customActive: false, customLayout: null, specError: false },
        dict,
      ),
    ).toBeNull();
    // Arabic in the English meal name is still refused.
    expect(
      validateInputs(
        { name: "Gala", date: "2999-01-01T19:00", meals: [{ en: "طبق لحم", ar: "" }], customActive: false, customLayout: null, specError: false },
        dict,
      ),
    ).not.toBeNull();
  });

  it("Settings PATCH accepts mealOptions []", async () => {
    const { event, hostSecret } = await createEventWithHostSecret({
      name: "Patch Meals",
      date: futureDate(),
      venueId: "grand-hall",
    });
    const res = await patchEventRoute(
      new NextRequest(`http://localhost/api/events/${event.id}?host=${hostSecret}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealOptions: [], mealOptionsAr: [] }),
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    expect((await getEvent(event.id))?.mealOptions).toEqual([]);
    await deleteEvent(event.id);
  });

  it("duplicate of a no-hall event stays hall-less", async () => {
    const source = await makeSeatlessEvent("Source Reception", {
      mealOptions: [],
      eventType: "standing-reception",
    });
    const { duplicateEvent } = await import("@/features/events");
    const copy = await duplicateEvent(source.id, {
      name: "Copy Reception",
      date: futureDate(),
    });
    expect(copy.event.venueId).toBeNull();
    expect(copy.event.eventType).toBe("standing-reception");
    expect(copy.event.mealOptions).toEqual([]);
    expect(await listTablesWithSeats(copy.event.id)).toEqual([]);
    await deleteEvent(copy.event.id);
    await deleteEvent(source.id);
  });
});

// ------------------------------------------------------- M3: guest journey

describe("M3 — guest journey: the seatless path", () => {
  it("seatless guest confirms with no hold and no bookings, meal null when no meals", async () => {
    const event = await makeSeatlessEvent("Reception No Meals", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Seatless Guest", partySize: 2 }]);
    const result = await confirmBooking(guest.id, null, null);
    expect(result.seats).toEqual([]);
    const stored = await getGuestById(guest.id);
    expect(stored?.status).toBe("CONFIRMED");
    expect(stored?.meal).toBeNull();
    expect(stored?.partySize).toBe(2);
    // The payload derives straight to the entry card.
    expect(
      deriveStepFromPayload(
        { status: "CONFIRMED", source: "private", approved: true },
        "invite",
        false,
      ),
    ).toBe("card");
    await deleteEvent(event.id);
  });

  it("seatless guest confirms with a meal when the event has meals", async () => {
    const event = await makeSeatlessEvent("Wedding Meals", {
      mealOptions: ["Meat dish", "Vegetarian dish"],
    });
    const [guest] = await saveGuests(event.id, [{ name: "Wedding Guest", partySize: 1 }]);
    await confirmBooking(guest.id, "Meat dish", null);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    expect((await getGuestById(guest.id))?.meal).toBe("Meat dish");
    await deleteEvent(event.id);
  });

  it("seatless guest confirms through the route with meal null", async () => {
    const event = await makeSeatlessEvent("Route Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Route Guest", partySize: 1 }]);
    const res = await postConfirm(guest.token!, { meal: null });
    expect(res.status).toBe(200);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    await deleteEvent(event.id);
  });

  it("seated guest still gets NO_VALID_HOLD without a hold", async () => {
    const event = await makeEvent(`Seated ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Seated Guest", partySize: 1 }]);
    await expect(confirmBooking(guest.id, "Meat", null)).rejects.toMatchObject({
      code: "NO_VALID_HOLD",
    });
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
    await deleteEvent(event.id);
  });

  it("seated guest with a hold still confirms, meal still required by the client gate", async () => {
    const event = await makeEvent(`Seated Meal ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Meal Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    // The client gate: no meal picked + meals exist → button disabled.
    const seatedEvent = (await getEvent(event.id))!;
    const blocked = confirmStepHtml({
      event: seatedEvent,
      meal: null,
      hasSeating: true,
      heldCount: 1,
    });
    expect(blocked).toContain('disabled=""');
    expect(blocked).toContain(dicts.en.pickMealFirst);
    // …and with a meal picked the button enables.
    const open = confirmStepHtml({
      event: seatedEvent,
      meal: "Meat dish",
      hasSeating: true,
      heldCount: 1,
    });
    expect(open).not.toContain('disabled=""');
    // The server still confirms the held seat.
    await confirmBooking(guest.id, "Meat dish", null);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    await deleteEvent(event.id);
  });

  it("seatless confirm step: attendance heading, no meal section, button enabled", async () => {
    const event = await makeSeatlessEvent("Step Reception", { mealOptions: [] });
    const html = confirmStepHtml({
      event,
      meal: null,
      hasSeating: false,
      heldCount: 0,
    });
    expect(html).toContain(dicts.en.confirmAttendance);
    expect(html).not.toContain(dicts.en.chooseYourMeal);
    expect(html).not.toContain(dicts.en.pickMealFirst);
    expect(html).not.toContain('disabled=""');
    await deleteEvent(event.id);
  });

  it("D13 — seatless confirm rewords the access question: step-free only, no 'near the entrance'", async () => {
    const seatless = await makeSeatlessEvent("D13 Reception", { mealOptions: [] });
    const seatlessHtml = confirmStepHtml({
      event: seatless,
      meal: null,
      hasSeating: false,
      heldCount: 0,
    });
    expect(seatlessHtml).toContain(dicts.en.accessChoiceTitleSeatless);
    // React escapes the apostrophe in static markup.
    expect(seatlessHtml).toContain("No, I&#x27;m fine");
    expect(seatlessHtml).toContain(dicts.en.accessStepFree);
    expect(seatlessHtml).not.toContain(dicts.en.accessChoiceTitle);
    expect(seatlessHtml).not.toContain(dicts.en.accessEntrance);
    await deleteEvent(seatless.id);

    // The seated question is unchanged: entrance + step-free.
    const seated = await makeEvent(`D13 Seated ${Date.now()}`);
    const seatedHtml = confirmStepHtml({
      event: seated,
      meal: null,
      hasSeating: true,
      heldCount: 1,
    });
    expect(seatedHtml).toContain(dicts.en.accessChoiceTitle);
    expect(seatedHtml).toContain(dicts.en.accessEntrance);
    expect(seatedHtml).toContain(dicts.en.accessStepFree);
    expect(seatedHtml).not.toContain(dicts.en.accessChoiceTitleSeatless);
    await deleteEvent(seated.id);
  });

  it("decline / rejoin are unchanged for a seatless guest", async () => {
    const event = await makeSeatlessEvent("Decline Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Declining Guest", partySize: 1 }]);
    await declineInvitation(guest.id);
    expect((await getGuestById(guest.id))?.status).toBe("DECLINED");
    // A declined guest cannot confirm.
    await expect(confirmBooking(guest.id, null, null)).rejects.toMatchObject({
      code: "GUEST_DECLINED",
    });
    // …but can rejoin through the route.
    const res = await rejoinRoute(
      new NextRequest(`http://localhost/api/invite/${guest.token!}/rejoin`, {
        method: "POST",
      }),
      { params: Promise.resolve({ token: guest.token! }) },
    );
    expect(res.status).toBe(200);
    expect((await getGuestById(guest.id))?.status).toBe("INVITED");
    // And confirm after rejoining.
    await confirmBooking(guest.id, null, null);
    expect((await getGuestById(guest.id))?.status).toBe("CONFIRMED");
    await deleteEvent(event.id);
  });

  it("meal-only change works on a seatless event; a seat change still refuses", async () => {
    const event = await makeSeatlessEvent("Change Reception", {
      mealOptions: ["Meat dish", "Vegetarian dish"],
    });
    const [guest] = await saveGuests(event.id, [{ name: "Changing Guest", partySize: 1 }]);
    await confirmBooking(guest.id, "Meat dish", null);
    const changed = await changeSeatAndMeal(guest.id, [], "Vegetarian dish");
    expect(changed.seats).toEqual([]);
    expect((await getGuestById(guest.id))?.meal).toBe("Vegetarian dish");
    await expect(
      changeSeatAndMeal(guest.id, ["seat-that-does-not-exist"], "Meat dish"),
    ).rejects.toMatchObject({ code: "NO_VALID_HOLD" });
    await deleteEvent(event.id);
  });
});

// ------------------------------------------------------------- M4: check-in

describe("M4 — check-in: the seatless path", () => {
  it("seatless CONFIRMED guest checks in 200 with null table/seat labels", async () => {
    const event = await makeSeatlessEvent("Door Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Arriving Guest", partySize: 1 }]);
    await confirmBooking(guest.id, null, null);
    const result = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tableLabel).toBeNull();
      expect(result.seatLabel).toBeNull();
      expect(result.guestId).toBe(guest.id);
    }
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    await deleteEvent(event.id);
  });

  it("seated unconfirmed guest is still refused NOT_CONFIRMED", async () => {
    const event = await makeEvent(`Door Seated ${Date.now()}`);
    const [pending] = await saveGuests(event.id, [{ name: "Not Yet", partySize: 1 }]);
    const result = await checkIn({
      operationId: newOperationId(),
      code: pending.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("NOT_CONFIRMED");
      expect(result.message).toMatch(/no confirmed booking/);
    }
    await deleteEvent(event.id);
  });

  it("manual check-in by guest id works seatless, with null labels", async () => {
    const event = await makeSeatlessEvent("Manual Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Manual Guest", partySize: 1 }]);
    await confirmBooking(guest.id, null, null);
    const result = await checkIn({
      operationId: newOperationId(),
      guestId: guest.id,
      method: "manual-name",
      scannedAt: "2027-03-12T19:05:00.000Z",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.tableLabel).toBeNull();
      expect(result.seatLabel).toBeNull();
    }
    await deleteEvent(event.id);
  });

  it("offline-outbox sync accepts a seatless scan", async () => {
    const event = await makeSeatlessEvent("Outbox Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Outbox Guest", partySize: 1 }]);
    await confirmBooking(guest.id, null, null);
    const synced = await syncCheckIns([
      {
        operationId: newOperationId(),
        code: guest.entryCode!,
        scannedAt: "2027-03-12T19:02:00.000Z",
      },
    ]);
    expect(synced.accepted).toHaveLength(1);
    expect(synced.rejected).toEqual([]);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    await deleteEvent(event.id);
  });

  it("seatless INVITED guest with a valid code is let in (no booking to require)", async () => {
    // The M4 decision, pinned: on a seatless event the door does not
    // invent a confirmation — there is no table that could stay
    // empty — so a valid code is enough. The wedding name-list case
    // ("whoever comes, comes") needs this; a seated event keeps the
    // NOT_CONFIRMED gate (see the test above).
    const event = await makeSeatlessEvent("Walk-in Reception", { mealOptions: [] });
    const [guest] = await saveGuests(event.id, [{ name: "Walk-in Guest", partySize: 1 }]);
    const result = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: "2027-03-12T19:02:00.000Z",
    });
    expect(result.ok).toBe(true);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");
    await deleteEvent(event.id);
  });
});

// ------------------------------------------------------- §7.4 dashboard guard

describe("§7.4 guard — a no-hall event does not crash the dashboard read path", () => {
  it("GET /api/events/[id] answers venue undefined + zero tables, no throw", async () => {
    const event = await makeSeatlessEvent("Guard Reception", { mealOptions: [] });
    const res = await getEventRoute(
      new NextRequest(`http://localhost/api/events/${event.id}`),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.event.venueId).toBeNull();
    expect(body.venue).toBeUndefined();
    expect(body.tables).toEqual([]);
    // Stats are host-only, so an anonymous read answers null —
    // the point is the read does not throw.
    expect(body.stats).toBeNull();
    await deleteEvent(event.id);
  });

  it("DashboardHeader renders with a null venue: name + date, no venue line, no crash", () => {
    const html = renderToStaticMarkup(
      React.createElement(LanguageProvider, {
        initialLang: "en",
        initialDict: dicts.en,
        children: React.createElement(DashboardHeader, {
          event: {
            id: "evt-guard",
            name: "Guard Reception",
            date: "2027-03-12T19:00:00",
            venueId: null,
          } as unknown as Event,
          venue: null,
          theme: THEME,
          settingsHref: "/events/evt-guard/settings",
          duplicateHref: "/events/evt-guard/duplicate",
        }),
      }),
    );
    expect(html).toContain("Guard Reception");
    // The date renders; no venue name can appear (there is none).
    expect(html).toContain("Mar");
  });
});

// ------------------------------------------------------------- i18n parity

describe("M2 — i18n: the new keys exist in both languages", () => {
  it("preset + no-hall + attendance keys are present EN + AR, language-pure", () => {
    for (const lang of ["en", "ar"] as const) {
      const d = dicts[lang];
      expect(d.eventTypeTitle).toBeTruthy();
      expect(d.eventTypeAnnualDinner).toBeTruthy();
      expect(d.eventTypeWedding).toBeTruthy();
      expect(d.eventTypeStandingReception).toBeTruthy();
      expect(d.eventTypeConference).toBeTruthy();
      expect(d.eventTypeOpenHouse).toBeTruthy();
      expect(d.eventTypeCustom).toBeTruthy();
      expect(d.noHall).toBeTruthy();
      expect(d.noHallLine).toBeTruthy();
      expect(d.confirmAttendance).toBeTruthy();
      expect(d.mealNoneHint).toBeTruthy();
    }
    // Language purity: no Arabic script in the English strings, no
    // Latin letters in the Arabic ones (the toggle itself is the only
    // exception, and it is not among these keys).
    const ar = /[؀-ۿ]/;
    const latin = /[A-Za-z]/;
    for (const key of [
      "eventTypeTitle",
      "eventTypeWedding",
      "noHall",
      "confirmAttendance",
      "mealNoneHint",
    ] as const) {
      expect(dicts.en[key]).not.toMatch(ar);
      expect(dicts.ar[key]).not.toMatch(latin);
    }
    expect(Object.keys(dicts.en).length).toBe(Object.keys(dicts.ar).length);
  });
});
