/**
 * Phase 3, M5 — dashboard seatless rendering.
 *
 * Proved without a browser (renderToStaticMarkup, same pattern as
 * tests/section-2c.test.ts and tests/place-cards.test.ts):
 * - StatsSection without seating is an ATTENDANCE card: "arrived /
 *   invited", no "hall" wording — the "hall is filling up" line
 *   never renders seatless, in either language. With seating the
 *   hall line is unchanged.
 * - StatsSection hides the shortfalls block without seating even
 *   when the payload (stale) carries shortfalls.
 * - MealCounts hides entirely when mealOptions is empty.
 * - NeedsYou: the deadline item retargets off #meals — #meals while
 *   meals exist, #seat-requests with seating but no meals, and it
 *   hides entirely when neither exists. VIP and seat-request items
 *   are seating-only.
 * - LinksPanel hides the seat-cap field without seating.
 * - PrintSection seatless + meals: caterer sheet only (covers count
 *   PEOPLE, meals count per guest by status); no seating plan, no
 *   place cards. Seatless + no meals: the whole section hides.
 * - The composer gates are pinned structurally (Dashboard.tsx is a
 *   thin composer; the rendered result is pinned by verify:screens
 *   in M7, per tests/dashboard-split.test.ts).
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));
import { useTempDb, makeEvent } from "./setup";
import {
  createEvent,
  eventStats,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { getVenue } from "@/features/seating";
import { effectiveTheme, type Event, type GuestView, type VenueTheme } from "@/lib/types";
import { listGuests, saveGuests } from "@/features/guests";
import { getGuestById } from "@/features/guests";
import { confirmBooking, declineInvitation } from "@/features/seating";
import { checkIn } from "@/features/checkin";
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import StatsSection, { type DashboardStats } from "@/components/dashboard/StatsSection";
import MealCounts from "@/components/dashboard/MealCounts";
import NeedsYou from "@/components/dashboard/NeedsYou";
import LinksPanel from "@/components/dashboard/LinksPanel";
import PrintSection from "@/components/dashboard/PrintSection";
import { DEFAULT_VENUES } from "@/features/seating";

await useTempDb();

const en = dicts.en;
const GRAND: VenueTheme = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme;

function providerProps(lang: "en" | "ar", children: React.ReactNode) {
  return { initialLang: lang, initialDict: getDict(lang), children };
}

function render(children: React.ReactNode, lang: "en" | "ar" = "en") {
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, providerProps(lang, children)),
  );
}

const BASE_STATS: DashboardStats = {
  invited: 8,
  confirmed: 6,
  declined: 0,
  pending: 2,
  arrived: 3,
  meals: {},
  attendancePct: 38,
  pendingApproval: 0,
  shortfalls: [],
  // Living Demo (020): a real event has no samples.
  sampleGuests: 0,
};

async function makeSeatlessEvent(name: string, mealOptions?: string[]) {
  return createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: null,
    ...(mealOptions !== undefined ? { mealOptions } : {}),
  });
}

describe("StatsSection — attendance card without seating", () => {
  it("seatless: 'arrived / invited', never the hall line (EN + AR)", () => {
    const htmlEn = render(
      createElement(StatsSection, { stats: BASE_STATS, theme: GRAND, hasSeating: false }),
      "en",
    );
    expect(htmlEn).toContain("3 of 8 expected guests have arrived");
    expect(htmlEn).not.toContain("The hall is filling up");
    expect(htmlEn).not.toContain("hall");
    const htmlAr = render(
      createElement(StatsSection, { stats: BASE_STATS, theme: GRAND, hasSeating: false }),
      "ar",
    );
    expect(htmlAr).toContain("اللي وصلوا 3 من 8 متوقعين");
    expect(htmlAr).not.toContain("القاعة بتمتلئ");
  });

  it("seated: the hall line is unchanged", () => {
    const html = render(
      createElement(StatsSection, { stats: BASE_STATS, theme: GRAND, hasSeating: true }),
      "en",
    );
    expect(html).toContain("The hall is filling up");
  });

  it("seatless at zero arrivals still says nobody has arrived yet", () => {
    const html = render(
      createElement(StatsSection, {
        stats: { ...BASE_STATS, arrived: 0, attendancePct: 0 },
        theme: GRAND,
        hasSeating: false,
      }),
      "en",
    );
    expect(html).toContain("No one has arrived yet");
  });

  it("seatless: the shortfalls block hides even with a stale shortfall payload", () => {
    const html = render(
      createElement(StatsSection, {
        stats: {
          ...BASE_STATS,
          shortfalls: [
            { guestId: "g1", guestName: "Stale", partySize: 3, bookedSeats: 0, missing: 3 },
          ],
        },
        theme: GRAND,
        hasSeating: false,
      }),
      "en",
    );
    expect(html).not.toContain("Stale");
  });

  it("seatless stats from a real event: the card shows the status-based numbers", async () => {
    const event = await makeSeatlessEvent(`Stats ${Date.now()}`, ["Meat", "Vegetarian"]);
    const [a, b, c] = await saveGuests(event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 3 },
      { name: "C", partySize: 1 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Vegetarian", null);
    await confirmBooking(c.id, "Meat", null);
    await checkIn({
      code: (await getGuestById(c.id))!.entryCode!,
      operationId: `op-dash-c-${Date.now()}`,
      scannedAt: new Date().toISOString(),
    });
    const stats = await eventStats(event.id);
    expect(stats.confirmed).toBe(6);
    expect(stats.arrived).toBe(1);
    const html = render(
      createElement(StatsSection, { stats, theme: GRAND, hasSeating: false }),
      "en",
    );
    expect(html).toContain("1 of 6 expected guests have arrived");
    expect(html).not.toContain("hall");
  });
});

describe("MealCounts — hides when mealOptions is empty", () => {
  it("no meals → renders nothing; meals → renders the chips", async () => {
    const noMeals = await makeSeatlessEvent(`No Meals ${Date.now()}`, []);
    const stats = await eventStats(noMeals.id);
    const empty = render(
      createElement(MealCounts, { event: noMeals, stats, theme: GRAND }),
      "en",
    );
    expect(empty).toBe("");
    const seated = await makeEvent(`Meals ${Date.now()}`);
    const seatedStats = await eventStats(seated.id);
    const full = render(
      createElement(MealCounts, { event: seated, stats: seatedStats, theme: GRAND }),
      "en",
    );
    expect(full).toContain(en.mealOptions);
  });
});

describe("NeedsYou — deadline retargets off #meals; VIP/seat items are seating-only", () => {
  const deadline = "2027-03-01T18:00:00.000Z";
  const base = {
    pendingApproval: 0,
    nonResponders: 0,
    numbersDeadline: deadline,
    vipUnseated: 0,
    accessRequests: 0,
    seatRequests: 0,
    theme: GRAND,
  };
  it("meals on → deadline links to #meals", () => {
    const html = render(createElement(NeedsYou, { ...base, hasMeals: true, hasSeating: true }), "en");
    expect(html).toContain('href="#meals"');
  });
  it("seating on, meals off → deadline links to the queue", () => {
    const html = render(createElement(NeedsYou, { ...base, hasMeals: false, hasSeating: true }), "en");
    expect(html).toContain('href="#seat-requests"');
    expect(html).not.toContain('href="#meals"');
  });
  it("neither meals nor seating → no deadline item at all", () => {
    const html = render(createElement(NeedsYou, { ...base, hasMeals: false, hasSeating: false }), "en");
    expect(html).not.toContain("Meal numbers due");
    expect(html).toContain(en.needsNone);
  });
  it("VIP unseated + seat requests show seated, hide seatless", () => {
    const seated = render(
      createElement(NeedsYou, { ...base, numbersDeadline: null, vipUnseated: 2, seatRequests: 3, hasMeals: true, hasSeating: true }),
      "en",
    );
    expect(seated).toContain("2 VIP guests without a seat");
    expect(seated).toContain("3 seat requests waiting");
    const seatless = render(
      createElement(NeedsYou, { ...base, numbersDeadline: null, vipUnseated: 2, seatRequests: 3, hasMeals: false, hasSeating: false }),
      "en",
    );
    expect(seatless).not.toContain("VIP guests without a seat");
    expect(seatless).not.toContain("seat requests waiting");
    expect(seatless).toContain(en.needsNone);
  });
});

describe("LinksPanel — seat-cap field hides without seating", () => {
  it("general mode seatless: no seat cap; seated: seat cap present", async () => {
    const event = await makeEvent(`Links ${Date.now()}`);
    const general = { ...event, linkMode: "general" as const };
    const noop = () => {};
    const seatless = render(
      createElement(LinksPanel, {
        event: general, guests: [], theme: GRAND, busy: false,
        onPatchSettings: noop, hasSeating: false,
      }),
      "en",
    );
    expect(seatless).not.toContain(en.seatCap);
    const seated = render(
      createElement(LinksPanel, {
        event: general, guests: [], theme: GRAND, busy: false,
        onPatchSettings: noop, hasSeating: true,
      }),
      "en",
    );
    expect(seated).toContain(en.seatCap);
  });
});

describe("PrintSection — seatless keeps the caterer sheet only", () => {
  it("seatless + meals: caterer sheet with people counts, no plan, no place cards", async () => {
    const event = await makeSeatlessEvent(`Caterer ${Date.now()}`, ["Meat", "Vegetarian"]);
    const [a, b, c] = await saveGuests(event.id, [
      { name: "A", partySize: 2 },
      { name: "B", partySize: 3 },
      { name: "C", partySize: 1 },
    ]);
    await confirmBooking(a.id, "Meat", null);
    await confirmBooking(b.id, "Vegetarian", null);
    await declineInvitation(c.id);
    const guests: GuestView[] = await listGuests(event.id);
    const html = render(
      createElement(PrintSection, { event, guests, tables: [], theme: GRAND, hasSeating: false }),
      "en",
    );
    expect(html).toContain(en.printCatererButton);
    expect(html).not.toContain(en.printButton);
    expect(html).not.toContain(en.placeCardsTitle);
    expect(html).not.toContain(en.printNamesPerTable);
    expect(html).not.toContain('id="print-cards"');
    // Covers count PEOPLE: A 2 + B 3 = 5 (C declined).
    expect(html).toContain("Total covers: 5");
    expect(html).toContain("Meat");
    expect(html).toContain("Vegetarian");
  });

  it("seatless + no meals: the whole section hides", async () => {
    const event = await makeSeatlessEvent(`Nothing ${Date.now()}`, []);
    await saveGuests(event.id, [{ name: "A", partySize: 1 }]);
    const guests: GuestView[] = await listGuests(event.id);
    const html = render(
      createElement(PrintSection, { event, guests, tables: [], theme: GRAND, hasSeating: false }),
      "en",
    );
    expect(html).toBe("");
  });

  it("seated: plan button + place cards still render", async () => {
    const event = await makeEvent(`Seated Print ${Date.now()}`);
    const venue = await getVenue(event.venueId);
    const theme = effectiveTheme(event, venue!);
    const html = render(
      createElement(PrintSection, {
        event,
        guests: await listGuests(event.id),
        tables: await listTablesWithSeats(event.id),
        theme,
        hasSeating: true,
      }),
      "en",
    );
    expect(html).toContain(en.printButton);
    expect(html).toContain(en.placeCardsTitle);
    expect(html).toContain('id="print-plan"');
  });
});

describe("Dashboard composer — seating gates (structural pin)", () => {
  it("every seating section is gated on `d.seating`, and VIP has its reason line", () => {
    const composer = fs.readFileSync(
      path.join(process.cwd(), "src/components/Dashboard.tsx"),
      "utf8",
    );
    // CI264: the seating sections live in SeatingSections.tsx; splice
    // its body at the composer's usage point so every gate below is
    // still proven across the extraction (same pattern as
    // dashboard-division.test.ts). The usage itself is pinned first —
    // a missing <SeatingSections /> fails here, not silently.
    expect(composer).toMatch(/<SeatingSections[\s>]/);
    const seating = fs.readFileSync(
      path.join(process.cwd(), "src/components/dashboard/SeatingSections.tsx"),
      "utf8",
    );
    const src = composer.replace(/<SeatingSections[^>]*\/>/, seating);
    // The derivation lives in the hook (the composer stays thin —
    // dashboard-split.test.ts pins Dashboard.tsx at ≤ 265 lines).
    const hookSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/dashboard/useDashboard.ts"),
      "utf8",
    );
    expect(hookSrc).toContain("hasSeating(data.event, data.tables)");
    expect(src).toContain("d.seating");
    for (const section of [
      "HallMapSection",
      "SuggestionsSection",
      "SeatingRulesPanel",
      "ApprovalQueue",
      "BulkSeating",
      "SwapSection",
    ]) {
      expect(src).toContain(section);
    }
    // S8: Hall place gates on venue (look-only map without
    // tables); seating sections hide behind the seating gate.
    expect(src).toMatch(/\{caps\.hasHall && venue && \(/);
    expect(src).toContain("<HallMapSection");
    expect(composer).toMatch(/\{d\.seating && \(\s*<SeatingSections/);
    expect(src).toMatch(/\{d\.seating && \(?\s*<SuggestionsSection/);
    expect(src).toMatch(/\{d\.seating && <SeatingRulesPanel/);
    expect(src).toMatch(/\{d\.seating && <ApprovalQueue/);
    expect(src).toMatch(/\{d\.seating && \(?\s*<BulkSeating/);
    expect(src).toMatch(/\{d\.seating && \(?\s*<SwapSection/);
    // VIP: hidden with a reason line (R9), never silently absent.
    expect(src).toContain("vipNeedsSeating");
    // The attendance card, meal counts and print section all receive
    // the seating flag.
    expect(src).toContain("hasSeating={d.seating}");
    // Wave 4 Slice 3: NeedsYou became the exception inbox; the
    // catering freeze self-gates on mealOptions (no meals, no card).
    expect(src).toContain("<ExceptionInbox");
    expect(src).toContain("<CateringFreeze");
  });
});
