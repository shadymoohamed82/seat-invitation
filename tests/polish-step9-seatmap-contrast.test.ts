/**
 * Step 9 polish (items 5 + 6, reworked by D-C4) — SeatMap chrome
 * on a dark host card.
 *
 * EVIDENCE (Step 8 verify, v1 dashboard screenshot, read again for
 * this round): on the dashboard's dark live card, the "See the hall
 * in 3D" pill renders dark gold on near-black — the button's text
 * is theme.ink (dark brown for a light venue) with NO background,
 * so it sits on the card's black, not on the map's cream. The same
 * screenshot shows the map's bottom fading to dark and the legend
 * ("Available / Booked / VIP reserved") dim below it.
 *
 * FIX (D-C4, theme/token layer — never one page): SeatMap takes a
 * `chromeInk` prop — the ink of the surface the map sits on. The
 * toolbar pills, the zoomed-table readout, the retry link and the
 * legend render in it; the map itself keeps the venue theme.
 * Default is theme.ink, so every light-surface caller is
 * unchanged; the dashboard caller passes the card's ink (#faf6ef,
 * .card-live — HallMapSection, recorded for the coordinator).
 * The first version of this fix (items 5/6) gave the pills the
 * map's own surface as a background instead; the prop supersedes
 * it — a cream island on a dark card is not the fix, the chrome
 * must wear the surface's own ink.
 *
 * Item 6's second half stays: the map gradient's bottom stop is
 * the same 18% wash as an OPAQUE mix (mixHex(bg, ink, 0.18)) —
 * the old translucent `${theme.ink}18` let a dark parent bleed
 * through and darken the map bottom, dimming the ENTRANCE chip
 * and the bottom tables with it.
 *
 * Harness: static markup (m7 pattern). The assertions read the
 * rendered inline styles, not the source.
 */
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { dicts } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { SeatMap } from "@/components/SeatMap";
import { DEFAULT_VENUES } from "@/features/seating";
import { generateLayout } from "@/features/seating";
import { mixHex } from "@/lib/types";
import type { TableWithSeats } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {} }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });

const GRAND_HALL = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const THEME = GRAND_HALL.theme;

function tables(): TableWithSeats[] {
  const { tables: generated } = generateLayout({
    roundTables: 8,
    seatsPerRound: 8,
    longTables: 0,
    seatsPerLong: 20,
    vipTables: 0,
    danceFloor: true,
  });
  return generated.map((t) => ({
    ...t,
    id: `t-${t.label}`,
    eventId: "evt-preview",
    seats: Array.from({ length: t.seats }, (_, i) => ({
      id: `t-${t.label}-s${i + 1}`,
      tableId: `t-${t.label}`,
      eventId: "evt-preview",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
    })),
  })) as TableWithSeats[];
}

function renderMap(chromeInk?: string): string {
  return renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      {
        initialLang: "en",
        initialDict: dicts.en,
        children: React.createElement(SeatMap, {
          tables: tables(),
          theme: THEME,
          viewOnly3D: true,
          ...(chromeInk ? { chromeInk } : {}),
          // Render the sibling pills too: find-my-table derives
          // from mySeatIds, whole-hall from a zoomed table.
          mySeatIds: new Set(["t-T-01-s1"]),
          initialZoomTableLabel: "T-01",
        }),
      },
    ),
  );
}

/** The inline style attribute of the first element matching `re`. */
function styleOf(html: string, re: RegExp): string {
  const m = html.match(re);
  if (!m) throw new Error(`no match for ${re}`);
  const style = m[0].match(/style="([^"]*)"/);
  if (!style) throw new Error(`no style in ${m[0].slice(0, 120)}`);
  return style[1];
}

describe("Step 9 items 5 + 6 — SeatMap reads on a dark host card", () => {
  it("item 5 / D-C4: the 2D/3D switch wears the chrome ink (default: the venue theme's ink), with no background", () => {
    // Product41 stronger: one segmented switch, both states
    // pressed-named, chrome ink on the switch, no background.
    const html = renderMap();
    const style = styleOf(html, /<span[^>]*data-hall-mode-switch[^>]*>/);
    expect(style).toContain(`color:${THEME.ink}`);
    expect(style).not.toContain("background:");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="3D · See the hall in 3D"');
  });

  it("item 5 / D-C4: the sibling toolbar pills wear the same chrome ink", () => {
    const html = renderMap();
    for (const label of [dicts.en.findMyTable, dicts.en.showWholeHall]) {
      const style = styleOf(html, new RegExp(`<button[^>]*>${label}</button>`));
      expect(style).toContain(`color:${THEME.ink}`);
      expect(style).not.toContain("background:");
    }
  });

  it("D-C4: a dark-surface caller passes its own ink and the chrome follows it", () => {
    const html = renderMap("#FAF6EF");
    for (const re of [
      /<span[^>]*data-hall-mode-switch[^>]*>/,
      /<button[^>]*>Find my table<\/button>/,
      /<button[^>]*>Show the whole hall<\/button>/,
      /<div class="mt-3 flex flex-wrap[^>]*>/,
    ]) {
      expect(styleOf(html, re)).toContain("color:#FAF6EF");
    }
  });

  it("item 6: the map gradient's bottom stop is opaque (no translucent ink wash)", () => {
    const html = renderMap();
    const opaqueBottom = mixHex(THEME.bg, THEME.ink, 0.18);
    expect(html).toContain(
      `linear-gradient(180deg, ${THEME.bg} 0%, ${THEME.bg} 70%, ${opaqueBottom} 100%)`,
    );
    expect(html).not.toContain(`${THEME.ink}18`);
  });

  it("item 6 / D-C4: the legend row wears the chrome ink, with no background strip", () => {
    const html = renderMap();
    const style = styleOf(
      html,
      /<div class="mt-3 flex flex-wrap[^>]*>/,
    );
    expect(style).toContain(`color:${THEME.ink}`);
    expect(style).not.toContain("background:");
  });
});
