/**
 * Integration round, Step 3 — Creation correctness.
 *
 * Four small, independent, pure-correctness fixes, one file:
 * - E P1 — the template snapshot round-trips `eventType`: a template
 *   saved from a wedding highlights "wedding" on apply (before, the
 *   flagship stayed highlighted though the settings were the
 *   template's); an old snapshot with no label still loads and
 *   applies as "custom", on the form fill and on the kept apply
 *   path (fill + POST /api/events — the server apply route was
 *   deleted in Step 6, E P8).
 * - C#1 — claiming an event adopts the templates saved from it
 *   through the secret link (owner-NULL rows of that one event only;
 *   other events' rows and already-owned rows are untouched), so
 *   they appear on /home.
 * - C#10-O3 — the check-in counts read in PEOPLE, like the door
 *   view: arrived + still-outside adds up to expected, never rows
 *   vs people.
 * - C#5 — "1 guest" singular in EN + AR ("1 guests" no more), at
 *   both call sites (home "Needs you" + dashboard strip), including
 *   the three sibling keys in the strip.
 *
 * Runs on the temp SQLite DB from tests/setup.ts (useTempDb), never
 * on live.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));
import { useTempDb } from "./setup";
import { NextRequest } from "next/server";
import { POST as createRoute } from "@/app/api/events/route";
import { createEvent, getEvent } from "@/features/events";
import { ensureVenues, DEFAULT_VENUES } from "@/features/seating";
import {
  createTemplateFromEvent,
  getTemplate,
  listTemplates,
  templateSnapshotSchema,
} from "@/features/templates";
import { buildCreateBody, templateSnapshotFill } from "@/lib/shared/new-event-derived";
import { claimEvent, createAccount } from "@/lib/host-accounts";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { declineInvitation } from "@/features/seating";
import { checkIn, stillOutside } from "@/features/checkin";
import { newOperationId } from "@/lib/tokens";
import { formatHomeNeed } from "@/app/home/organizer-home";
import { formatNeedsCount } from "@/lib/i18n-core";
import { getDict } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import type { VenueTheme } from "@/lib/types";

await useTempDb();

const FUTURE = "2028-03-12T19:00:00";
const PASSWORD = "correct-horse-battery-staple";
const GRAND: VenueTheme = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme;

function render(children: React.ReactNode, lang: "en" | "ar" = "en") {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, {
      initialLang: lang,
      initialDict: getDict(lang),
      children,
    }),
  );
}

describe("E P1 — template snapshot round-trips eventType", () => {
  it("saves the source event's type, fills it, and the kept apply path records it", async () => {
    await ensureVenues();
    const source = await createEvent({
      name: "Step3 wedding source",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      eventType: "wedding",
    });
    const template = await createTemplateFromEvent(source.id, "Wedding setup", null);
    expect(template.snapshot.eventType).toBe("wedding");
    const fill = templateSnapshotFill(template.snapshot);
    expect(fill.eventType).toBe("wedding");
    // The kept apply path: the fill's label rides buildCreateBody
    // into POST /api/events, and the created event records it.
    const body = buildCreateBody(
      {
        name: "Wedding copy",
        date: FUTURE,
        linkMode: fill.linkMode,
        pickMode: fill.pickMode,
        doorMode: fill.doorMode,
        meals: fill.meals,
        inviteText: fill.inviteText,
        customActive: false,
        customVenueName: "",
        customSeats: 0,
        customLayout: null,
        customPhoto: null,
        customTheme: GRAND,
        venueId: "grand-hall",
        signedIn: false,
        saveToAccount: false,
        lang: "en",
        noHall: false,
        eventType: fill.eventType,
      },
      getDict("en"),
    );
    const res = await createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    expect((await getEvent(data.event.id))!.eventType).toBe("wedding");
  });

  it("an old snapshot with no label still loads and applies as custom", async () => {
    await ensureVenues();
    const source = await createEvent({
      name: "Step3 unlabelled source",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const template = await createTemplateFromEvent(source.id, "Old setup", null);
    // The stored row genuinely carries no label: JSON drops the
    // undefined field, so a pre-Step-3 snapshot parses as-is.
    expect("eventType" in template.snapshot).toBe(false);
    expect(() => templateSnapshotSchema.parse(template.snapshot)).not.toThrow();
    const fill = templateSnapshotFill(template.snapshot);
    expect(fill.eventType).toBe("custom");
    const body = buildCreateBody(
      {
        name: "Old copy",
        date: FUTURE,
        linkMode: fill.linkMode,
        pickMode: fill.pickMode,
        doorMode: fill.doorMode,
        meals: fill.meals,
        inviteText: fill.inviteText,
        customActive: false,
        customVenueName: "",
        customSeats: 0,
        customLayout: null,
        customPhoto: null,
        customTheme: GRAND,
        venueId: "grand-hall",
        signedIn: false,
        saveToAccount: false,
        lang: "en",
        noHall: false,
        eventType: fill.eventType,
      },
      getDict("en"),
    );
    const res = await createRoute(
      new NextRequest("http://localhost/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    expect(res.status).toBe(201);
    const data = (await res.json()) as { event: { id: string } };
    expect((await getEvent(data.event.id))!.eventType).toBe("custom");
  });
});

describe("C#1 — claim adopts the event's secret-link templates", () => {
  it("backfills owner on NULL-owner rows of the claimed event only", async () => {
    await ensureVenues();
    const { account } = await createAccount("step3-claim@example.com", PASSWORD);
    const eventA = await createEvent({
      name: "Step3 claim A",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const eventB = await createEvent({
      name: "Step3 claim B",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    const adopted = await createTemplateFromEvent(eventA.id, "Saved before claim", null);
    const alreadyOwned = await createTemplateFromEvent(eventA.id, "Already mine", account.id);
    const otherEvent = await createTemplateFromEvent(eventB.id, "Another event", null);
    expect(adopted.ownerAccountId).toBeNull();

    const result = await claimEvent(eventA.id, account.id);
    expect(result.outcome).toBe("claimed");

    expect((await getTemplate(adopted.id))!.ownerAccountId).toBe(account.id);
    expect((await getTemplate(alreadyOwned.id))!.ownerAccountId).toBe(account.id);
    expect((await getTemplate(otherEvent.id))!.ownerAccountId).toBeNull();
    // The /home path — listTemplates(accountId, null) — now sees it.
    const homeIds = (await listTemplates(account.id, null)).map((t) => t.id);
    expect(homeIds).toContain(adopted.id);
    expect(homeIds).not.toContain(otherEvent.id);
  });
});

describe("C#10-O3 — check-in counts read in people-units", () => {
  it("arrived + still-outside adds up to expected, in people not rows", async () => {
    const event = await createEvent({
      name: "Step3 counts",
      date: "2027-03-12T19:00:00",
      venueId: null,
    });
    const [arriving, big, single, declined] = await saveGuests(event.id, [
      { name: "Arriving", partySize: 2 },
      { name: "Big party", partySize: 4 },
      { name: "Single", partySize: 1 },
      { name: "Declined", partySize: 3 },
    ]);
    await declineInvitation(declined.id);

    const before = await stillOutside(event.id);
    expect(before.arrived).toBe(0);
    expect(before.expected).toBe(7); // 2 + 4 + 1 people; declined excluded
    expect(before.stillOutside).toHaveLength(3); // rows — not the sentence's unit

    const checked = await checkIn({
      operationId: newOperationId(),
      code: arriving.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId: event.id,
    });
    expect(checked.ok).toBe(true);

    const after = await stillOutside(event.id);
    const outsidePeople = after.stillOutside.reduce((sum, g) => sum + g.partySize, 0);
    expect(after.arrived).toBe(2); // a party of 2 inside, not "1 guest row"
    expect(after.expected).toBe(7);
    expect(outsidePeople).toBe(5);
    expect(after.arrived + outsidePeople).toBe(after.expected);
  });

  it("an unapproved guest the seatless door refuses cannot break the sum (C#10)", async () => {
    // A general-link guest starts approved = 0. C#10 (market
    // readiness): the seatless door REFUSES them now — the seatless
    // let-in is for INVITED (approved) guests, not for guests the
    // host has not approved yet. They show as pending approval,
    // counted nowhere, and the sum still adds up.
    const event = await createEvent({
      name: "Step3 counts edge",
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      // Approval opt-in: instant is the default now, and this
      // test's subject is the unapproved guest.
      pickMode: "approval",
    });
    await saveGuests(event.id, [{ name: "Approved party", partySize: 2 }]);
    const walkIn = await registerGeneralGuest(event.id, "Walk in");
    const checked = await checkIn({
      operationId: newOperationId(),
      code: walkIn.entryCode!,
      scannedAt: new Date().toISOString(),
      eventId: event.id,
    });
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.error).toBe("NOT_APPROVED");

    const result = await stillOutside(event.id);
    const outsidePeople = result.stillOutside.reduce((sum, g) => sum + g.partySize, 0);
    expect(result.expected).toBe(2);
    expect(outsidePeople).toBe(2);
    expect(result.arrived).toBe(0);
    expect(result.arrived + outsidePeople).toBe(result.expected);
    expect(result.pendingApproval).toHaveLength(1);
    expect(result.pendingApproval[0].guestId).toBe(walkIn.id);
  });
});

describe("C#5 — '1 guest' singular in EN and AR", () => {
  it("formatNeedsCount picks the singular at 1, the plural template otherwise", () => {
    expect(formatNeedsCount(1, "1 guest hasn't replied", "{count} guests haven't replied")).toBe(
      "1 guest hasn't replied",
    );
    expect(formatNeedsCount(0, "1 guest hasn't replied", "{count} guests haven't replied")).toBe(
      "0 guests haven't replied",
    );
    expect(formatNeedsCount(2, "1 guest hasn't replied", "{count} guests haven't replied")).toBe(
      "2 guests haven't replied",
    );
  });

  it("formatHomeNeed: 1 guest singular, 0 / 2+ plural, EN + AR", () => {
    const en = getDict("en");
    expect(
      formatHomeNeed({ kind: "approvals", eventId: "e1", eventName: "Dinner", count: 1 }, en, "en"),
    ).toBe("1 person waiting for approval");
    expect(
      formatHomeNeed(
        { kind: "nonResponders", eventId: "e1", eventName: "Dinner", count: 1 },
        en,
        "en",
      ),
    ).toBe("1 person hasn't replied");
    expect(
      formatHomeNeed({ kind: "approvals", eventId: "e1", eventName: "Dinner", count: 0 }, en, "en"),
    ).toBe("0 people waiting for approval");
    expect(
      formatHomeNeed({ kind: "approvals", eventId: "e1", eventName: "Dinner", count: 2 }, en, "en"),
    ).toBe("2 people waiting for approval");
    expect(
      formatHomeNeed(
        { kind: "nonResponders", eventId: "e1", eventName: "Dinner", count: 5 },
        en,
        "en",
      ),
    ).toBe("5 people haven't replied");

    const ar = getDict("ar");
    expect(
      formatHomeNeed({ kind: "approvals", eventId: "e1", eventName: "Dinner", count: 1 }, ar, "ar"),
    ).toBe("شخص واحد مستني الموافقة");
    expect(
      formatHomeNeed(
        { kind: "nonResponders", eventId: "e1", eventName: "Dinner", count: 1 },
        ar,
        "ar",
      ),
    ).toBe("شخص واحد لسه مردّش");
    expect(
      formatHomeNeed({ kind: "approvals", eventId: "e1", eventName: "Dinner", count: 2 }, ar, "ar"),
    ).toBe("2 أشخاص مستنيين الموافقة");
    expect(
      formatHomeNeed(
        { kind: "nonResponders", eventId: "e1", eventName: "Dinner", count: 11 },
        ar,
        "ar",
      ),
    ).toBe("11 أشخاص لسه مردّوش");
  });

});

describe("D4 meal sentinel (plan E10 pin, row 5 slice 5F)", () => {
  it("explicit [] means no meals on the HALL branch; omitted means the default two", async () => {
    await ensureVenues();
    const none = await createEvent({
      name: "D4 hall no meals",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      mealOptions: [],
      mealOptionsAr: [],
    });
    expect((await getEvent(none.id))?.mealOptions).toEqual([]);
    expect((await getEvent(none.id))?.mealOptionsAr).toEqual([]);
    const omitted = await createEvent({
      name: "D4 hall default meals",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect((await getEvent(omitted.id))?.mealOptions).toEqual([
      "Meat dish",
      "Vegetarian dish",
    ]);
    expect((await getEvent(omitted.id))?.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
  });

  it("explicit [] means no meals on the NO-HALL branch; omitted means the default two", async () => {
    const none = await createEvent({
      name: "D4 no-hall no meals",
      date: "2027-03-12T19:00:00",
      venueId: null,
      mealOptions: [],
      mealOptionsAr: [],
    });
    expect((await getEvent(none.id))?.mealOptions).toEqual([]);
    expect((await getEvent(none.id))?.mealOptionsAr).toEqual([]);
    const omitted = await createEvent({
      name: "D4 no-hall default meals",
      date: "2027-03-12T19:00:00",
      venueId: null,
    });
    expect((await getEvent(omitted.id))?.mealOptions).toEqual([
      "Meat dish",
      "Vegetarian dish",
    ]);
    expect((await getEvent(omitted.id))?.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
  });
});
