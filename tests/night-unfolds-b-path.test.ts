/**
 * Direction B "The Night Unfolds" — B-PATH: the golden path.
 *
 * What this file proves (renderToString + the pure curve helper):
 * - goldenPathD draws an S-curve from the entrance to the seat:
 *   it starts at the entrance point, ends exactly at the seat
 *   point, and bows through the middle of the hall (both control
 *   points sit at the vertical midpoint);
 * - a SeatMap given pathSeatId marks exactly that seat's dot with
 *   the destination pulse (night-dest-pulse) and no other seat;
 * - without a pathSeatId no seat pulses;
 * - the path overlay itself needs layout (it is MEASURED from the
 *   seat's real rendered centre, so it lands on the real seat in
 *   any hall shape) — it does not render server-side, where there
 *   is nothing to measure; the harness screenshots prove it in the
 *   browser, including that the ENTRANCE label sits clear of the
 *   start dot and that the path mirrors under RTL (it follows the
 *   measured seat, so there is nothing to mirror by hand).
 *
 * What it cannot prove: the 900 ms draw in motion, the measured
 * end point equalling the seat's on-screen centre (that is the
 * harness's job — a layout assertion in the Playwright pass), and
 * reduced-motion (no path at all — harness pass).
 *
 * NOTE (S-16): SeatMap/HallStep call useLang(), which throws outside
 * <LanguageProvider> — every render here goes through renderWithLang
 * (provider + the EN dict, router mocked), same as
 * tests/loading-hygiene.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import React from "react";

// LanguageProvider calls useRouter, so the router is mocked; the
// provider needs the active dict synchronously (S-16: initialDict).
// S-16 also made useLang() throw outside <LanguageProvider> — every
// render below goes through renderWithLang.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

Object.assign(globalThis, { React });
import { SeatMap, goldenPathD } from "@/components/SeatMap";
import HallStep from "@/components/invite/HallStep";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getDict } from "@/lib/i18n";
import { DEFAULT_VENUES } from "@/features/seating";
import type { SeatView, TableWithSeats } from "@/lib/types";

function renderWithLang(el: React.ReactElement): string {
  return renderToString(
    React.createElement(LanguageProvider, {
      initialLang: "en",
      initialDict: getDict("en"),
      children: el,
    }),
  );
}

const GRAND = DEFAULT_VENUES.find((v) => v.id === "grand-hall")!;
const THEME = GRAND.theme;

function seat(id: string, status: SeatView["status"] = "FREE"): SeatView {
  return {
    id,
    tableId: "t1",
    eventId: "e1",
    label: "1",
    status,
    heldByGuestId: null,
    holdExpiresAt: null,
    bookedByGuestId: null,
    tableLabel: "T-01",
    tableKind: "round",
    tableVip: false,
    tableX: 30,
    tableY: 40,
  };
}

function roundTable(): TableWithSeats {
  return {
    id: "t1",
    eventId: "e1",
    label: "T-01",
    kind: "round",
    x: 30,
    y: 40,
    vip: false,
    seats: [seat("s1"), seat("s2", "HELD"), seat("s3")],
  };
}

describe("B-PATH — goldenPathD", () => {
  it("starts at the entrance and ends exactly at the seat", () => {
    const d = goldenPathD(100, 400, 250, 120);
    expect(d).toBe("M 100 400 C 100 260, 250 260, 250 120");
  });
  it("is a straight vertical line when the seat is above the entrance", () => {
    expect(goldenPathD(100, 400, 100, 120)).toBe(
      "M 100 400 C 100 260, 100 260, 100 120",
    );
  });
});

describe("B-PATH — destination pulse", () => {
  it("marks exactly the path seat's dot, no other", () => {
    const html = renderWithLang(
      React.createElement(SeatMap, {
        tables: [roundTable()],
        theme: THEME,
        mySeatIds: new Set(["s2"]),
        onSeatClick: () => {},
        pathSeatId: "s2",
      }),
    );
    expect(html.match(/night-dest-pulse/g)?.length).toBe(1);
  });
  it("marks nothing without a path seat", () => {
    const html = renderWithLang(
      React.createElement(SeatMap, {
        tables: [roundTable()],
        theme: THEME,
        mySeatIds: new Set(["s2"]),
        onSeatClick: () => {},
      }),
    );
    expect(html).not.toContain("night-dest-pulse");
  });
  it("the path overlay needs layout, so it does not render server-side", () => {
    const html = renderWithLang(
      React.createElement(SeatMap, {
        tables: [roundTable()],
        theme: THEME,
        mySeatIds: new Set(["s2"]),
        onSeatClick: () => {},
        pathSeatId: "s2",
      }),
    );
    expect(html).not.toContain("night-path-draw");
  });
});

describe("B-PATH — HallStep wires the path to the latest held seat", () => {
  it("passes the held seat through and slides the confirm bar up", () => {
    const venue = { ...GRAND, photo: null } as unknown as Parameters<
      typeof HallStep
    >[0]["venue"];
    const html = renderWithLang(
      React.createElement(HallStep, {
        tables: [roundTable()],
        venue,
        theme: THEME,
        myHeld: [seat("s2", "HELD")],
        myHeldIds: new Set(["s2"]),
        holdExpiresAt: null,
        partySize: 1,
        bookedCount: 0,
        seatLabelOf: (s: SeatView) => `T-01 · ${s.label}`,
        notice: null,
        onSeatClick: () => {},
        onConfirm: () => {},
        onBack: () => {},
        onHoldExpired: () => {},
        onDismissNotice: () => {},
      }),
    );
    expect(html).toContain("night-dest-pulse");
    expect(html).toContain("night-bar-rise");
  });
});
