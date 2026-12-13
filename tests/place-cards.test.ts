/**
 * Printable place cards / table tents (full-team round, Phase 2,
 * feature #4) — proof tests, proved without a browser:
 * - the card list is one card per confirmed guest (CONFIRMED +
 *   ARRIVED), sorted by table, across two tables, EN + AR names;
 * - a declined / invited / pending-approval guest never gets a
 *   card; a confirmed guest with no seat gets none either;
 * - a guest with no meal choice carries meal: null (the card shows
 *   the "no meal chosen" line, never a blank);
 * - a very long name survives in full — never truncated;
 * - a party guest gets ONE card listing all their seats;
 * - the per-table filter matches a guest when ANY of their seats
 *   is at that table;
 * - the rendered section carries the right name/table/seat/meal
 *   per guest, zero entry codes / tokens / QR anywhere, the plan
 *   print CSS and the cards print CSS never mix (one target's
 *   stylesheet is the one rendered), and the print button disables
 *   with a reason when there are no confirmed guests.
 * - (living-demo fix 1) a sample guest's card carries isSample and
 *   renders the "Sample guest" badge on the preview card, the
 *   printed card and the seating-plan name list, in EN and AR —
 *   and a real guest is marked nowhere.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

// The app's .tsx files compile JSX to React.createElement with no
// React import (Next's compiler provides it at build time); under
// vitest the global has to be provided here, before rendering.
(globalThis as unknown as { React: typeof React }).React = React;
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));
import { useTempDb, makeEvent } from "./setup";
import { getVenue } from "@/features/seating";
import { effectiveTheme } from "@/lib/types";
import { listGuests, saveGuests } from "@/features/guests";
import { holdSeat, confirmBooking, declineInvitation } from "@/features/seating";
import {
  listSeats,
  listTablesWithSeats,
} from "@/features/seating";
import { buildPlaceCards, type PlaceCardGuest } from "@/features/seating";
import PrintSection, {
  planPrintCss,
  placeCardsPrintCss,
} from "@/components/dashboard/PrintSection";
import { LanguageProvider } from "@/components/LanguageProvider";
import { dicts, getDict } from "@/lib/i18n";

await useTempDb();

const en = dicts.en;
const ar = dicts.ar;

/** Render inside the real provider so the AR dict is the one read. */
function renderWithLang(
  node: React.ReactNode,
  lang: "en" | "ar" = "en",
): string {
  return renderToString(
    createElement(
      LanguageProvider,
      { initialLang: lang, initialDict: getDict(lang) },
      node,
    ),
  );
}

function guest(
  name: string,
  status: PlaceCardGuest["status"],
  tableLabel: string,
  seatLabels: string[],
  meal: string | null = "Meat dish",
): PlaceCardGuest {
  return {
    id: `g-${name}`,
    name,
    status,
    meal,
    seats: seatLabels.map((seatLabel) => ({ tableLabel, seatLabel })),
  };
}

const LONG_NAME =
  "Abdelrahman Mohamed El-Sayed Hassan Abdelaziz Ibrahim Al-Qasr";

describe("place cards — card list (feature #4)", () => {
  it("12 confirmed guests across 2 tables → 12 cards, sorted by table, EN + AR names", () => {
    const guests: PlaceCardGuest[] = [
      guest("Sara Ahmed", "CONFIRMED", "T-01", ["S-1"]),
      guest("Omar Khalil", "CONFIRMED", "T-01", ["S-2"]),
      guest("Layla Nasser", "CONFIRMED", "T-01", ["S-3"]),
      guest("Hassan Ali", "CONFIRMED", "T-01", ["S-4"]),
      guest("Noor Sami", "ARRIVED", "T-01", ["S-5"]),
      guest(LONG_NAME, "CONFIRMED", "T-01", ["S-6"]),
      guest("Ahmed Youssef", "CONFIRMED", "T-02", ["S-1"]),
      guest("منى عبد الله", "CONFIRMED", "T-02", ["S-2"]),
      guest("Karim Adel", "CONFIRMED", "T-02", ["S-1", "S-2"], "Vegetarian dish"),
      guest("Youssef Taha", "CONFIRMED", "T-02", ["S-3"]),
      guest("Laila Mostafa", "CONFIRMED", "T-02", ["S-4"]),
      guest("Omar Farouk", "CONFIRMED", "T-02", ["S-5"], null),
    ];
    const cards = buildPlaceCards(guests, new Map());
    expect(cards).toHaveLength(12);
    expect(cards.slice(0, 6).every((c) => c.tableLabel === "T-01")).toBe(true);
    expect(cards.slice(6).every((c) => c.tableLabel === "T-02")).toBe(true);
    expect(cards.map((c) => c.name)).toContain("منى عبد الله");
    expect(cards.map((c) => c.name)).toContain(LONG_NAME);
  });

  it("declined / invited / pending-approval guests get no card; a confirmed guest with no seat gets none", () => {
    const guests: PlaceCardGuest[] = [
      guest("Dana", "DECLINED", "T-01", ["S-1"]),
      guest("Omar", "INVITED", "T-01", ["S-2"]),
      guest("Sara", "PENDING_APPROVAL", "T-01", ["S-3"]),
      { id: "g-seatless", name: "Seatless", status: "CONFIRMED", meal: "Meat dish", seats: [] },
      guest("Layla", "CONFIRMED", "T-01", ["S-4"]),
    ];
    const cards = buildPlaceCards(guests, new Map());
    expect(cards).toHaveLength(1);
    expect(cards[0].name).toBe("Layla");
  });

  it("a guest with no meal choice carries meal null; a party guest gets ONE card listing all seats", () => {
    const guests: PlaceCardGuest[] = [
      guest("NoMeal", "CONFIRMED", "T-01", ["S-1"], null),
      guest("Party", "CONFIRMED", "T-02", ["S-1", "S-2"], "Vegetarian dish"),
    ];
    const cards = buildPlaceCards(guests, new Map());
    expect(cards).toHaveLength(2);
    expect(cards.find((c) => c.name === "NoMeal")?.meal).toBeNull();
    const party = cards.find((c) => c.name === "Party")!;
    expect(party.seatLabels).toEqual(["S-1", "S-2"]);
  });

  it("a very long name survives in full, never truncated", () => {
    const cards = buildPlaceCards(
      [guest(LONG_NAME, "CONFIRMED", "T-01", ["S-1"])],
      new Map(),
    );
    expect(cards).toHaveLength(1);
    expect(cards[0].name).toBe(LONG_NAME);
    expect(cards[0].name.length).toBe(LONG_NAME.length);
  });

  it("the per-table filter matches a guest when ANY of their seats is at that table", () => {
    const spanning: PlaceCardGuest = {
      id: "g-span",
      name: "Spanning",
      status: "CONFIRMED",
      meal: "Meat dish",
      seats: [
        { tableLabel: "T-01", seatLabel: "S-8" },
        { tableLabel: "T-02", seatLabel: "S-1" },
      ],
    };
    const guests: PlaceCardGuest[] = [
      spanning,
      guest("Other", "CONFIRMED", "T-02", ["S-2"]),
    ];
    const t1 = buildPlaceCards(guests, new Map(), "T-01");
    expect(t1.map((c) => c.name)).toEqual(["Spanning"]);
    expect(t1[0].seatLabels).toEqual(["S-8", "S-1"]);
    const t2 = buildPlaceCards(guests, new Map(), "T-02");
    expect(t2.map((c) => c.name)).toEqual(["Spanning", "Other"]);
    expect(buildPlaceCards(guests, new Map(), "T-99")).toHaveLength(0);
  });

  it("display names ride on the card; the table is the first seat's table", () => {
    const cards = buildPlaceCards(
      [guest("Sara", "CONFIRMED", "T-01", ["S-3"])],
      new Map([["T-01", "Acme"]]),
    );
    expect(cards[0].tableLabel).toBe("T-01");
    expect(cards[0].tableDisplayName).toBe("Acme");
  });

  it("a sample guest's card carries isSample; a real guest's card does not (living-demo fix 1)", () => {
    const guests: PlaceCardGuest[] = [
      { ...guest("Sara Ahmed", "CONFIRMED", "T-01", ["S-1"]), isSample: true },
      guest("Omar Khalil", "CONFIRMED", "T-01", ["S-2"]),
    ];
    const cards = buildPlaceCards(guests, new Map());
    expect(cards.find((c) => c.name === "Sara Ahmed")?.isSample).toBe(true);
    expect(cards.find((c) => c.name === "Omar Khalil")?.isSample).toBe(false);
  });
});

describe("place cards — print CSS separation", () => {
  it("the cards stylesheet shows only #print-cards; the plan stylesheet only #print-plan", () => {
    const cardsCss = placeCardsPrintCss();
    expect(cardsCss).toContain("#print-cards");
    expect(cardsCss).not.toContain("#print-plan");
    expect(cardsCss).toContain("break-inside: avoid");
    expect(cardsCss).toContain("overflow-wrap: anywhere");
    expect(cardsCss).toContain("background: #fff");
    const planCss = planPrintCss();
    expect(planCss).toContain("#print-plan");
    expect(planCss).not.toContain("#print-cards");
  });

  it("both stylesheets collapse hidden content to zero height and pin the target to page 1", () => {
    // Measured 2026-12-05: visibility-only left the invisible
    // dashboard occupying its full flow height — the cards PDF was
    // 9 pages (5 blank, title alone on p6, cards on p7, 2 blank)
    // and the plan PDF 8 pages (plan on p1, 7 blank). The collapse
    // zeroes every non-target element's box, and the target is
    // absolutely positioned at the top of the first page.
    for (const [css, target] of [
      [placeCardsPrintCss(), "#print-cards"],
      [planPrintCss(), "#print-plan"],
    ] as const) {
      expect(css).toContain(`body *:not(${target}):not(${target} *)`);
      expect(css).toContain("height: 0 !important");
      expect(css).toContain("overflow: hidden !important");
      expect(css).toContain(`${target} { position: absolute; inset: 0;`);
    }
    // The collapse never matches the target's own subtree — the
    // cards keep their padding and their names keep wrapping.
    const cardsCss = placeCardsPrintCss();
    expect(cardsCss).toContain(".place-card { border: 1.5px solid #000; padding: 12px 14px;");
    expect(cardsCss).toContain("overflow-wrap: anywhere");
  });
});

describe("place cards — rendered dashboard section", () => {
  async function seedCardsEvent() {
    const event = await makeEvent("Place Cards Dinner");
    const [sara, omar, layla, dana, karim] = await saveGuests(event.id, [
      { name: "Sara Ahmed", partySize: 1 },
      { name: "Omar Khalil", partySize: 1 },
      { name: "Layla Nasser", partySize: 1 },
      { name: "Dana Declined", partySize: 1 },
      { name: "Karim Invited", partySize: 1 },
    ]);
    const seats = (await listSeats(event.id)).filter((s) => s.status === "FREE");
    await holdSeat(sara.id, seats[0].id);
    await confirmBooking(sara.id, "Vegetarian dish", null);
    await holdSeat(omar.id, seats[1].id);
    await confirmBooking(omar.id, null, null);
    await holdSeat(layla.id, seats[2].id);
    await confirmBooking(layla.id, "Meat dish", null);
    await declineInvitation(dana.id);
    const venue = await getVenue(event.venueId);
    const theme = effectiveTheme(event, venue!);
    return {
      event,
      guests: await listGuests(event.id),
      tables: await listTablesWithSeats(event.id),
      theme,
    };
  }

  it("renders the right name/table/seat/meal per guest, zero entry codes, no card for declined/invited", async () => {
    const { event, guests, tables, theme } = await seedCardsEvent();
    const html = renderToString(
      createElement(PrintSection, { event, guests, tables, theme }),
    );
    expect(html).toContain(en.placeCardsTitle);
    expect(html).toContain("3 cards");
    for (const name of ["Sara Ahmed", "Omar Khalil", "Layla Nasser"]) {
      expect(html).toContain(name);
    }
    expect(html).not.toContain("Dana Declined");
    expect(html).not.toContain("Karim Invited");
    // The meal line: a chosen meal by name, and the no-meal line
    // for the guest who confirmed without choosing.
    expect(html).toContain("Vegetarian dish");
    expect(html).toContain(en.placeCardsNoMeal);
    // Zero credentials anywhere in the rendered section: no entry
    // code, no token, no QR mention on any card.
    for (const g of guests) {
      if (g.entryCode) expect(html).not.toContain(g.entryCode);
      if (g.token) expect(html).not.toContain(g.token);
    }
    expect(html).not.toMatch(/qr-?code/i);
    // The cards print block exists and carries the cards.
    expect(html).toContain('id="print-cards"');
    expect(html).toContain('id="print-plan"');
  });

  it("no confirmed guests → the print button disables with a reason, and no card renders", async () => {
    const event = await makeEvent("No Cards Dinner");
    await saveGuests(event.id, [{ name: "Waiting Guest", partySize: 1 }]);
    const venue = await getVenue(event.venueId);
    const theme = effectiveTheme(event, venue!);
    const html = renderToString(
      createElement(PrintSection, {
        event,
        guests: await listGuests(event.id),
        tables: await listTablesWithSeats(event.id),
        theme,
      }),
    );
    expect(html).toContain("0 cards");
    expect(html).toContain(en.placeCardsEmpty);
    expect(html).toContain("disabled");
    expect(html).not.toContain("place-card-name");
  });

  it("a sample guest is badged on the preview card, the printed card and the plan name list — and nowhere else (living-demo fix 1)", async () => {
    const { event, guests, tables, theme } = await seedCardsEvent();
    // Sara is the sample; Omar and Layla are real. The badge must
    // mark Sara on every printed surface and mark nobody else.
    const marked = guests.map((g) =>
      g.name === "Sara Ahmed" ? { ...g, isSample: true } : g,
    );
    const htmlEn = renderWithLang(
      createElement(PrintSection, { event, guests: marked, tables, theme }),
      "en",
    );
    // Preview card + printed card + plan name list, plus the Wave 4
    // Slice 3 print pack (pack card + pack guest list + pack chart).
    expect(htmlEn.match(/Sample guest/g)?.length).toBe(6);
    expect(htmlEn).toContain("Sara Ahmed (Sample guest)");
    // The real guests carry no marker on any surface.
    expect(htmlEn).not.toContain("Omar Khalil (Sample guest)");
    expect(htmlEn).not.toContain("Layla Nasser (Sample guest)");
    const htmlAr = renderWithLang(
      createElement(PrintSection, { event, guests: marked, tables, theme }),
      "ar",
    );
    expect(htmlAr.match(/ضيف تجريبي/g)?.length).toBe(6);
    expect(htmlAr).toContain("Sara Ahmed (ضيف تجريبي)");
  });

  it("no sample guests → no badge anywhere on the printed surfaces", async () => {
    const { event, guests, tables, theme } = await seedCardsEvent();
    const html = renderToString(
      createElement(PrintSection, { event, guests, tables, theme }),
    );
    expect(html).not.toContain("Sample guest");
    expect(html).not.toContain("ضيف تجريبي");
  });
});
