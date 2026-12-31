/**
 * Wave 6 Worker P2 (a) + (b) — SeatMap accessibility + RTL proof tests.
 *
 * (a) Tables are interactive (tap to zoom on a guest map, tap to
 * select in the editor) but were plain <div role="button"> with NO
 * keyboard support: no tabIndex, no onKeyDown — a keyboard user
 * could never zoom a table or select one, and a screen reader got
 * no state (expanded/selected). The seat buttons inside were real
 * <button>s already (v2.5 B) — this pins that they stay buttons and
 * that table keys never fire from inside one.
 *
 * Contrast is PROVEN here, not assumed: every seat state (FREE /
 * HELD-by-other / BOOKED / VIP crown, plus "mine") must carry a
 * ≥3:1 boundary or fill against the hall background, in light AND
 * dark-derived palettes, for every venue. The old fills failed:
 * gold FREE was 2.25:1 on the light Grand Hall, burgundy BOOKED was
 * 2.22:1 on dark-bg venues, and a HELD-by-other dot sat at 0.55
 * opacity (~1.76:1).
 *
 * (b) The stage / dance-floor / entrance labels and the zoom chips
 * used Tailwind tracking-[0.3em]/[0.25em] + uppercase — in Arabic
 * that breaks letter joining (the words come out disconnected).
 * They now use the .caps-wide / .caps classes, which globals.css
 * neutralises under [dir="rtl"], and .eyebrow gets the same RTL
 * treatment (its 0.28em spacing broke Arabic field labels).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";

// S-16: this file renders SeatMap bare (no <LanguageProvider>);
// useLang falls back to the REGISTERED English dict, and this
// side-effect import is what registers it (the server module
// registers both languages at import). Test-only: production renders
// always go through the provider in layout.tsx.
import "@/lib/i18n";
// Vitest/esbuild compiles the components' JSX with the classic
// runtime (React.createElement) while Next uses the automatic one —
// the components intentionally import no React. Expose it globally
// for these render pins only; production is unaffected.
Object.assign(globalThis, { React });
import { SeatMap, deepGold, seatDotColors, tableKeyActivates } from "@/components/SeatMap";
import { contrastRatio, mixHex, toDarkTheme, type SeatView, type TableWithSeats, type VenueTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";

const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!.theme;

function seat(over: Partial<SeatView>): SeatView {
  return {
    id: "s1",
    tableId: "t1",
    eventId: "e1",
    label: "1",
    status: "FREE",
    heldByGuestId: null,
    holdExpiresAt: null,
    bookedByGuestId: null,
    tableLabel: "T-01",
    tableKind: "round",
    tableVip: false,
    tableX: 30,
    tableY: 30,
    ...over,
  };
}

function table(over: Partial<TableWithSeats> = {}): TableWithSeats {
  return {
    id: "t1",
    eventId: "e1",
    label: "T-01",
    kind: "round",
    x: 30,
    y: 30,
    vip: false,
    seats: [
      seat({ id: "s-free", label: "1", status: "FREE" }),
      seat({ id: "s-booked", label: "2", status: "BOOKED" }),
      seat({ id: "s-held", label: "3", status: "HELD" }),
      seat({ id: "s-mine", label: "4", status: "HELD" }),
    ],
    ...over,
  };
}

describe("seatDotColors — every state reads on every hall (≥3:1)", () => {
  for (const venue of DEFAULT_VENUES) {
    for (const [mode, theme] of [
      ["light", venue.theme],
      ["dark", toDarkTheme(venue.theme)],
    ] as [string, VenueTheme][]) {
      it(`${venue.id} ${mode}: FREE gold keeps its fill, its border reads`, () => {
        const c = seatDotColors(seat({ status: "FREE" }), false, theme);
        expect(c.fill).toBe(theme.gold);
        expect(contrastRatio(c.border, theme.bg)).toBeGreaterThanOrEqual(3);
      });
      it(`${venue.id} ${mode}: BOOKED burgundy reads (fill or border)`, () => {
        const c = seatDotColors(seat({ status: "BOOKED" }), false, theme);
        expect(c.fill).toBe(theme.burgundy);
        expect(
          Math.max(
            contrastRatio(c.fill, theme.bg),
            contrastRatio(c.border, theme.bg),
          ),
        ).toBeGreaterThanOrEqual(3);
      });
      it(`${venue.id} ${mode}: HELD by someone else reads at full opacity`, () => {
        const c = seatDotColors(seat({ status: "HELD" }), false, theme);
        expect(c.opacity).toBe(1);
        expect(contrastRatio(c.fill, theme.bg)).toBeGreaterThanOrEqual(3);
      });
      it(`${venue.id} ${mode}: my HELD seat keeps the gold fill with a reading border`, () => {
        const c = seatDotColors(seat({ status: "HELD" }), true, theme);
        expect(c.fill).toBe(theme.gold);
        expect(contrastRatio(c.border, theme.bg)).toBeGreaterThanOrEqual(3);
      });
      it(`${venue.id} ${mode}: VIP deep gold reads`, () => {
        expect(contrastRatio(deepGold(theme), theme.bg)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it("deepGold is still gold, not a new colour (45% theme gold)", () => {
    expect(deepGold(GRAND)).toBe(mixHex(GRAND.gold, GRAND.ink, 0.55));
  });
});

describe("tableKeyActivates — keyboard decides, seats stay in charge", () => {
  const tableEl = {} as EventTarget;
  const seatEl = {} as EventTarget;
  it("Enter on the table activates", () => {
    expect(tableKeyActivates("Enter", tableEl, tableEl)).toBe(true);
  });
  it("Space on the table activates", () => {
    expect(tableKeyActivates(" ", tableEl, tableEl)).toBe(true);
  });
  it("other keys do nothing", () => {
    for (const k of ["a", "Tab", "Escape", "ArrowDown", "Enter "]) {
      expect(tableKeyActivates(k, tableEl, tableEl)).toBe(false);
    }
  });
  it("a key from a nested seat button never activates the table", () => {
    expect(tableKeyActivates("Enter", seatEl, tableEl)).toBe(false);
    expect(tableKeyActivates(" ", seatEl, tableEl)).toBe(false);
  });
});

describe("SeatMap render pins — tables focusable, seats stay buttons", () => {
  it("guest map: table group + real label button with its zoom state", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: GRAND,
        mySeatIds: new Set<string>(),
        onSeatClick: () => {},
        allow3D: false,
      }),
    );
    // Rebuild38 axe fix: no div role=button wrapping seat buttons —
    // the table is a named group, its label a real button.
    expect(html).not.toContain('role="button"');
    expect(html).toContain('role="group" aria-label="T-01 1 free"');
    expect(html).toMatch(/<button[^>]*data-table-label="true"[^>]*aria-expanded="false"/);
    expect(html).toContain("T-01");
  });
  it("editor map: table group + real label button with its selected state", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: GRAND,
        onTableClick: () => {},
        selectedTableLabel: "T-01",
      }),
    );
    expect(html).not.toContain('role="button"');
    expect(html).toContain('role="group" aria-label="T-01 1 free"');
    expect(html).toMatch(/<button[^>]*data-table-label="true"[^>]*aria-pressed="true"/);
  });
  it("seats are real buttons with state in the label; booked is disabled", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: GRAND,
        mySeatIds: new Set(["s-mine"]),
        onSeatClick: () => {},
        allow3D: false,
      }),
    );
    expect(html).toContain("T-01, 1 — Available");
    expect(html).toContain("T-01, 2 — Booked");
    expect(html).toContain("T-01, 3 — Held");
    expect(html).toContain("T-01, 4 — Reserved for you");
    expect(html).not.toContain("Held for you");
    // The booked seat is a DISABLED button, not a span (v2.5 B).
    expect(html).toMatch(/<button[^>]*disabled[^>]*aria-label="T-01, 2 — Booked"/);
  });
  it("non-interactive map: tables carry no button role and no tab stop", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: GRAND,
        compact: true,
        showLegend: false,
      }),
    );
    expect(html).not.toContain('role="button"');
    expect(html).not.toContain("tabindex");
  });
  it("VIP table shows the crown in deep gold, not raw gold", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table({ vip: true })],
        theme: GRAND,
        compact: true,
        showLegend: false,
      }),
    );
    expect(html).toContain(deepGold(GRAND).toLowerCase());
  });
});

describe("RTL — letterspaced caps never reach Arabic headings", () => {
  it("stage / dance-floor / entrance labels use the RTL-safe caps classes", () => {
    const html = renderToString(
      React.createElement(SeatMap, {
        tables: [table()],
        theme: GRAND,
        compact: true,
        showLegend: false,
      }),
    );
    expect(html).toContain("caps-wide");
    expect(html).toContain("caps");
    expect(html).not.toContain("tracking-[0.3em]");
    expect(html).not.toContain("tracking-[0.25em]");
  });
  it("globals.css neutralises the caps + eyebrow spacing under [dir=rtl]", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "../src/app/globals.css"),
      "utf8",
    );
    expect(css).toContain('html[dir="rtl"] .caps-wide');
    expect(css).toContain('html[dir="rtl"] .caps');
    expect(css).toContain('html[dir="rtl"] .eyebrow');
    // The RTL block sets letter-spacing to 0 (Arabic joining intact).
    const rtlBlock = css.slice(css.indexOf('html[dir="rtl"] .caps-wide'));
    expect(rtlBlock).toContain("letter-spacing: 0");
  });
});
