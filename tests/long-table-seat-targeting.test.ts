/**
 * Long-table seat targeting — the S-24 bug class on long tables.
 *
 * The market-readiness fixes round proved the round-table version:
 * at compact scale the old uncapped hit area covered the neighbour's
 * centre, so a real tap on T-01,1's centre held T-01,2 (worst
 * button-box overlap 292.2 px²). The round fix capped seatHitPx by
 * the TRUE spacing (floor(spacing) − 2) — but longSeatHitPx was left
 * uncapped at dot+14 (28px / 24px) while a 20-seat long table spaces
 * its seats only ~17.5px apart on a 390px phone map (326px map).
 *
 * Hit resolution is DOM-native: every seat is a <button> of width
 * `hit`, centred on the seat centre, and the browser dispatches the
 * tap to the topmost button covering the point — the neighbour,
 * rendered later, wins any shared region. So a tap 5px off-centre
 * toward the neighbour (12.5px from the neighbour's centre, inside
 * both 28px boxes) HELD the neighbour: T-09,2→T-09,3 and
 * T-10,2→T-10,3, proved live by the proof worker on the merged tree
 * (button-box overlap ~274px² at its measured map width).
 *
 * The fix is the same cap the round tables got: longSeatHitPx =
 * capSeatHitPx(spacing), so no hit box ever covers a neighbour's
 * centre — a tap inside a box is always nearest that box's centre.
 * The visible dot is unchanged; only the invisible box shrinks.
 */
import { describe, expect, it } from "vitest";
import {
  capSeatHitPx,
  longSeatDotPx,
  longSeatHitPx,
  longSeatSpacingPx,
  longTableHeightPct,
  seatHitPx,
} from "@/features/seating";

/**
 * Model of the DOM hit test along one side of a long table: two
 * adjacent seat buttons are intervals of width `hit` centred on
 * centres `spacing` apart; a tap `d` px from seat A's centre toward
 * B is inside A's box iff d < hit/2, inside B's iff spacing − d <
 * hit/2 — and when both contain it, B (the later sibling) wins.
 */
function tapHits(
  mapWidthPx: number,
  d: number,
  seats = 20,
  hPct?: number,
): { tapped: boolean; neighbour: boolean } {
  const spacing = longSeatSpacingPx(mapWidthPx, seats, hPct);
  const hit = longSeatHitPx(mapWidthPx, seats, hPct);
  return { tapped: d < hit / 2, neighbour: spacing - d < hit / 2 };
}

describe("long-table seat targeting (S-24 class on long tables)", () => {
  it("a tap 5px off-centre toward the neighbour holds the TAPPED seat — T-09/T-10 at phone widths", () => {
    // The failing cases, proved live: a 390px phone renders the map
    // at ~326–340px; the tap sits 5px from the tapped centre and
    // ~12.5–13.3px from the neighbour's centre — inside both 28px
    // boxes before the fix, so the neighbour (later sibling) won.
    for (const width of [326, 340, 358, 300, 256]) {
      const { tapped, neighbour } = tapHits(width, 5);
      expect(tapped, `tap lands on the tapped seat at ${width}px`).toBe(true);
      expect(
        neighbour,
        `tap 5px off-centre must NOT be inside the neighbour's box at ${width}px`,
      ).toBe(false);
    }
  });

  it("exact-centre taps still land on the tapped seat at every width", () => {
    for (const width of [560, 358, 326, 300, 256]) {
      const { tapped, neighbour } = tapHits(width, 0);
      expect(tapped, `centre tap lands at ${width}px`).toBe(true);
      expect(neighbour, `centre tap must not reach the neighbour at ${width}px`).toBe(
        false,
      );
    }
  });

  it("hit boxes never overlap on a long table, at any seat count or table height", () => {
    // The tight invariant (the old layout-test bound, hit/2 <
    // spacing, is too loose: 14 < 17.5 passed while the boxes
    // overlapped by ~293px²). Boxes must not overlap at all, so a
    // tap is inside at most one box — and that box's centre is
    // always the nearest centre. hPct follows the seat count in
    // every generated hall (longTableHeightPct), and the explicit
    // short-slot heights cover a stored venue whose hPct deviates.
    for (const width of [560, 358, 326, 300, 256]) {
      for (const seats of [8, 10, 12, 16, 18, 20]) {
        const spacing = longSeatSpacingPx(width, seats, longTableHeightPct(seats));
        const hit = longSeatHitPx(width, seats, longTableHeightPct(seats));
        expect(hit / 2, `long hit half-width at ${width}px, ${seats} seats`).toBeLessThan(
          spacing / 2,
        );
        expect(hit, `long hit at ${width}px, ${seats} seats`).toBeLessThanOrEqual(
          longSeatDotPx(width) + 14,
        );
      }
      // Short slots: a 20-seat table stored with a shorter hPct
      // squeezes the same 10-per-side seats closer together.
      for (const hPct of [30, 21]) {
        const spacing = longSeatSpacingPx(width, 20, hPct);
        const hit = longSeatHitPx(width, 20, hPct);
        expect(
          hit / 2,
          `long hit half-width at ${width}px, 20 seats, hPct ${hPct}`,
        ).toBeLessThan(spacing / 2);
      }
    }
  });

  it("a tap anywhere between two adjacent centres lands on the NEAREST seat, never the further one", () => {
    // The behavioural spec, not just the bound: sweep the tap from
    // one centre to the next; at every offset the tap is inside at
    // most one box, and the box it is inside (if any) is the nearer
    // centre. The dead zone between boxes (≤2px) hits no seat.
    for (const width of [358, 326, 256]) {
      const spacing = longSeatSpacingPx(width);
      for (let d = 0; d <= spacing; d += 0.5) {
        const { tapped, neighbour } = tapHits(width, d);
        expect(
          tapped && neighbour,
          `tap ${d}px along the side at ${width}px is inside both boxes`,
        ).toBe(false);
        if (tapped) expect(d, `tap ${d}px at ${width}px`).toBeLessThanOrEqual(spacing / 2);
        if (neighbour)
          expect(d, `tap ${d}px at ${width}px`).toBeGreaterThanOrEqual(spacing / 2);
      }
    }
  });

  it("the old uncapped hit area fails the same check at 326px", () => {
    // Regression pin: the pre-fix formula (dot + 14 = 28px) reaches
    // 14px from the centre while the neighbour's centre is 17.5px
    // away — a tap 5px off-centre is 12.5px from the neighbour, well
    // inside the neighbour's box. The new capped value (15px) does
    // not reach it.
    const spacing = longSeatSpacingPx(326);
    const oldHit = longSeatDotPx(326) + 14; // the pre-fix formula
    expect(spacing - 5).toBeLessThan(oldHit / 2);
    expect(spacing - 5).toBeGreaterThan(longSeatHitPx(326) / 2);
    expect(longSeatHitPx(326)).toBe(15);
  });

  it("desktop is unchanged and the dot is unchanged", () => {
    // The cap only bites where the old value was wrong: at 560px
    // the spacing (30.1px) already fits the 28px box.
    expect(longSeatHitPx(560)).toBe(28);
    expect(longSeatHitPx(560, 20)).toBe(28);
    expect(longSeatSpacingPx(326)).toBeCloseTo(17.53, 1);
    expect(longSeatDotPx(560)).toBe(14);
    expect(longSeatDotPx(326)).toBe(14);
    expect(longSeatDotPx(256)).toBe(10);
    // The capped hit never shrinks below the visible dot in the
    // tested width range, so the dot stays fully tappable.
    for (const width of [560, 358, 326, 300, 256]) {
      expect(longSeatHitPx(width)).toBeGreaterThanOrEqual(longSeatDotPx(width));
    }
  });

  it("round-table behaviour is IDENTICAL (S-24 proof values pinned)", () => {
    // The fix touches only the long-table path. These are the exact
    // pre-fix values — if any of them moves, the round tables
    // regressed (market-fixes S-24 proof: 300/300 + 120/120 centres).
    // Note seatHitPx(560) is 27, not the old uncapped 28: the round
    // cap (floor(29.85) − 2) already bites at desktop width.
    expect(seatHitPx(560, 10, 1)).toBe(27);
    expect(seatHitPx(358, 10, 1)).toBe(17);
    expect(seatHitPx(326, 10, 1)).toBe(15);
    expect(seatHitPx(326, 10, 0.7)).toBe(10);
    expect(seatHitPx(256, 12, 0.7)).toBe(6);
    expect(capSeatHitPx(326, 17.53)).toBe(15);
  });
});
