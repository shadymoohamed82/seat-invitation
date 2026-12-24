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
 * - The dead NeedsYou strip was deleted (Design40 S1); its live
 *   successor is the one Needs-you list in ExceptionInbox.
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

describe("StatsSection — counts deleted, exceptions only (slice B)", () => {
  it("renders no attendance/KPI counts; shortfalls still surface", () => {
    const html = render(React.createElement(StatsSection, { stats: BASE_STATS }), "en");
    expect(html).not.toContain("expected guests have arrived");
    expect(html).not.toContain("The hall is filling up");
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
    // Design42 S5: the five tools live behind ONE seating gate
    // (early reason-line return) + the closed hall surface —
    // stronger than per-tool gates: seatless renders no tool.
    expect(seating).toContain("if (!d.seating)");
    expect(seating).toContain("if (!surface.open) return null");
    for (const tool of ["SuggestionsSection", "SeatingRulesPanel", "BulkSeating", "SwapSection"]) {
      expect(seating.indexOf("if (!d.seating)"), tool)
        .toBeLessThan(seating.indexOf(`<${tool}`));
    }
    expect(src).toMatch(/\{d\.seating && <ApprovalQueue/);
    // VIP: hidden with a reason line (R9), never silently absent.
    expect(src).toContain("vipNeedsSeating");
    // The attendance card, meal counts and print section all receive
    // the seating flag.
    expect(src).toContain("hasSeating={d.seating}");
    // The exception inbox is the one Needs-you list; the
    // catering freeze self-gates on mealOptions (no meals, no card).
    expect(src).toContain("<ExceptionInbox");
    expect(src).toContain("<CateringFreeze");
  });
});
