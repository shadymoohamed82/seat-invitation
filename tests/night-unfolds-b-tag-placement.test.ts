/**
 * TAGFIX — "Your seat" tag placement rule (Direction B, B-PATH).
 *
 * The defect (DIR manifest gap 5, seen in
 * verify/guest-party2-held1-390.png): for a top-row seat the tag
 * rides above the destination dot straight into the STAGE chip —
 * the tag sat ON the chip's bottom edge. For a mid-hall seat it
 * sits cleanly above the dot.
 *
 * The rule (pure `yourSeatTagHidden` in SeatMap.tsx): the tag stays
 * ABOVE the dot by default and is OMITTED when — and only when —
 * the above-tag would intersect the STAGE chip (tag top above the
 * chip's bottom edge AND horizontal overlap). The seat centre and
 * map size are the measured pathGeom, the chip box is stageBox, so
 * it holds for ANY hall shape. The destination stays marked by the
 * gold end-dot, the once-pulse and the path terminus, and the hold
 * card below the map names the seat.
 *
 * WHY OMIT, NOT FLIP BELOW: flip-below was implemented first and
 * probed in a real browser at 390px — the flipped tag lands ON the
 * table label (the centred "T-01" sits one orbit-radius below the
 * top seat, the tag needs 36px below the seat centre). Above is the
 * stage chip, below is the table label, the sides are the
 * neighbouring seat dots: there is no free 84×20px box next to a
 * top-row seat, so omitting beats printing a label over a label.
 *
 * What this file proves (pure helper, no DOM needed):
 * - the demo's top-row seat (T-01 top, the exact seat in the
 *   defect screenshot) hides the tag;
 * - a mid-hall seat keeps the tag — the fix changes nothing there;
 * - a top-row seat OUTSIDE the stage chip's x-range keeps the tag
 *   (the rule is a collision test, not a "top row" test);
 * - no stage chip at all (venue feature occupies the stage band)
 *   means the tag always renders, however high the seat;
 * - the boundary is exact: tag top exactly on the chip's bottom
 *   edge renders, 1px into it hides;
 * - a narrower custom stage chip narrows the hide zone with it.
 *
 * What it cannot prove: the tag's real on-screen box (that is the
 * browser probe's job — it reads the overlay's data-night-tag
 * attribute and the tag's/stage chip's bounding rectangles, and the
 * screenshots).
 *
 * Geometry used (phone width, from tests/layout.test.ts: the map is
 * 358px wide, so 458px tall at HALL_ASPECT 100/128; STAGE is
 * {x0:22, x1:78, y0:2, y1:9}, so its bottom edge is 9% of 458 ≈
 * 41px from the map top). T-01 sits at y=20 with a seat-orbit
 * radius of 6.74% of height, so its top seat is at (20 − 6.74)% ≈
 * 61px; T-03's top seat is at (42 − 6.74)% ≈ 161px.
 */
import { describe, expect, it } from "vitest";
import {
  NIGHT_TAG_GAP_PX,
  NIGHT_TAG_HALF_WIDTH_PX,
  NIGHT_TAG_HEIGHT_PX,
  nightTagPlacement,
  nightTagRectFor,
  yourSeatTagHidden,
  type NightTagRect,
} from "@/components/SeatMap";
import { STAGE } from "@/features/seating";

// Phone map, as in tests/layout.test.ts.
const MAP_W = 358;
const MAP_H = 458;
// Stage bottom edge, px from the map top.
const STAGE_BOTTOM = (STAGE.y1 / 100) * MAP_H;

describe("yourSeatTagHidden — TAGFIX placement rule", () => {
  it("keeps the documented geometry constants (gap 16, tag height 20)", () => {
    expect(NIGHT_TAG_GAP_PX).toBe(16);
    expect(NIGHT_TAG_HEIGHT_PX).toBe(20);
    expect(NIGHT_TAG_HALF_WIDTH_PX).toBe(60);
  });

  it("hides the tag for the demo top-row seat (T-01 top — the defect screenshot)", () => {
    // T-01 centre x=37% of 358 ≈ 132px; top seat ey ≈ 61px.
    // Tag above would span [25, 45]px — across the stage bottom (41px).
    const ex = (37 / 100) * MAP_W;
    const ey = ((20 - 6.74) / 100) * MAP_H;
    expect(ey).toBeLessThan(STAGE_BOTTOM + NIGHT_TAG_GAP_PX + NIGHT_TAG_HEIGHT_PX);
    expect(yourSeatTagHidden(ex, ey, MAP_W, MAP_H, STAGE)).toBe(true);
  });

  it("hides the tag for the other top-row VIP table (T-02 top)", () => {
    const ex = (63 / 100) * MAP_W;
    const ey = ((20 - 6.74) / 100) * MAP_H;
    expect(yourSeatTagHidden(ex, ey, MAP_W, MAP_H, STAGE)).toBe(true);
  });

  it("keeps the tag for a mid-hall seat (T-03 top — tag clears the stage)", () => {
    const ex = (24 / 100) * MAP_W;
    const ey = ((42 - 6.74) / 100) * MAP_H;
    expect(yourSeatTagHidden(ex, ey, MAP_W, MAP_H, STAGE)).toBe(false);
  });

  it("keeps the tag for a generic mid-hall seat", () => {
    expect(yourSeatTagHidden(200, 200, MAP_W, MAP_H, STAGE)).toBe(false);
  });

  it("keeps the tag for a top-row seat outside the stage chip's x-range", () => {
    // A seat at the hall's far edge, as high as T-01's top seat:
    // its tag clears the chip sideways (chip spans 22–78% ≈ 79–
    // 279px; the tag's 60px half-width must clear that span).
    // ex=20 would NOT clear it — its tag reaches 80px, 1px into the
    // chip — so the genuinely-clear seats sit at the very edges.
    expect(yourSeatTagHidden(10, 61, MAP_W, MAP_H, STAGE)).toBe(false);
    expect(yourSeatTagHidden(348, 61, MAP_W, MAP_H, STAGE)).toBe(false);
  });

  it("never hides when there is no stage chip (venue feature owns the band)", () => {
    expect(yourSeatTagHidden(132, 61, MAP_W, MAP_H, null)).toBe(false);
  });

  it("boundary: tag top exactly on the chip's bottom edge renders; 1px in hides", () => {
    const ex = (50 / 100) * MAP_W;
    const eyOnEdge = STAGE_BOTTOM + NIGHT_TAG_GAP_PX + NIGHT_TAG_HEIGHT_PX;
    expect(yourSeatTagHidden(ex, eyOnEdge, MAP_W, MAP_H, STAGE)).toBe(false);
    expect(yourSeatTagHidden(ex, eyOnEdge - 1, MAP_W, MAP_H, STAGE)).toBe(true);
  });

  it("a narrower custom stage chip narrows the hide zone with it", () => {
    const narrowStage = { x0: 40, x1: 60, y0: 2, y1: 9 };
    // Same high seat, centred under the narrow chip: still hides.
    expect(yourSeatTagHidden(179, 61, MAP_W, MAP_H, narrowStage)).toBe(true);
    // Same high seat, but left of the narrow chip (x≈17%): its tag
    // spans [0, 120]px, clear of the chip's [143, 215]px: renders.
    // (x=37% would NOT clear it — the tag reaches 192px, into the
    // chip — so the clear case sits further out.)
    expect(yourSeatTagHidden(60, 61, MAP_W, MAP_H, narrowStage)).toBe(false);
  });
});

/**
 * D10 (market readiness) — move first. The dense-hall probe (browser,
 * 390px, Grand Hall) showed the above-only rule prints the tag OVER
 * the table label for side and bottom seats: a right-side seat's
 * above-tag lands inside its own table across the "T-03" label, and
 * a bottom seat's above-tag strikes through the "T-05" label.
 * `nightTagPlacement` tries the outward side first (table centre →
 * seat), then above/below/left/right, against the stage chip, the
 * printed labels and the map edges — and hides only when no side is
 * clear. Seat dots are deliberately NOT obstacles (a dot-hard rule
 * would hide the tag almost everywhere on a dense round table).
 *
 * Geometry: orbit radius 31px (6.74% of 458). Table centres used:
 * T-03 (86, 192), T-02 (225, 92), T-07 (288, 278), T-08 (288, 390),
 * T-05 (102, 390). Label rects are the component's own estimates:
 * a round table's label is its centre ±18×9; the dance-floor text
 * is centred in its zone (147..211 × 215..243); the entrance text
 * is centred at (179, 442) ±42×8; the overlay's "↑ ENTRANCE" line
 * sits at (179, 408..420).
 */
const labelAt = (cx: number, cy: number): NightTagRect => ({
  x0: cx - 18, x1: cx + 18, y0: cy - 9, y1: cy + 9,
});
const DANCE_TEXT: NightTagRect = { x0: 147, y0: 215, x1: 211, y1: 243 };
const ENTRANCE_TEXT: NightTagRect = { x0: 137, y0: 434, x1: 221, y1: 450 };
const ENTRANCE_ARROW: NightTagRect = { x0: 139, y0: 408, x1: 219, y1: 420 };
const FEATURE_LABELS = [DANCE_TEXT, ENTRANCE_TEXT, ENTRANCE_ARROW];

describe("nightTagPlacement — D10 move first", () => {
  it("rects: above/below centre on the seat, left/right centre vertically, 16px gap", () => {
    expect(nightTagRectFor("above", 200, 200)).toEqual({ x0: 140, y0: 164, x1: 260, y1: 184 });
    expect(nightTagRectFor("below", 200, 200)).toEqual({ x0: 140, y0: 216, x1: 260, y1: 236 });
    expect(nightTagRectFor("left", 200, 200)).toEqual({ x0: 100, y0: 190, x1: 184, y1: 210 });
    expect(nightTagRectFor("right", 200, 200)).toEqual({ x0: 216, y0: 190, x1: 300, y1: 210 });
  });

  it("top seat keeps above (the probe's clean T-03 top case)", () => {
    // T-03 top seat (86, 161): above-tag spans y 125..145 — clear
    // of the stage (bottom 41) and of its own label (183..201).
    expect(
      nightTagPlacement(86, 161, MAP_W, MAP_H, STAGE, { x: 86, y: 192 }, [labelAt(86, 192), ...FEATURE_LABELS]),
    ).toBe("above");
  });

  it("bottom seat goes below (the probe's T-08 bottom case)", () => {
    // T-08 bottom seat (288, 421): below-tag spans y 437..457, x
    // 228..348 — clear of the entrance text (ends x 221) and of
    // its own label (381..399).
    expect(
      nightTagPlacement(288, 421, MAP_W, MAP_H, STAGE, { x: 288, y: 390 }, [labelAt(288, 390), ...FEATURE_LABELS]),
    ).toBe("below");
  });

  it("right-side seat goes right (the probe's T-03 seat 4 case)", () => {
    // T-03 right seat (117, 192): right-tag spans x 133..233, y
    // 182..202 — clear of its own label (ends x 104) and of the
    // dance-floor text (starts y 215).
    expect(
      nightTagPlacement(117, 192, MAP_W, MAP_H, STAGE, { x: 86, y: 192 }, [labelAt(86, 192), ...FEATURE_LABELS]),
    ).toBe("right");
  });

  it("left-side seat goes left (T-07 left seat)", () => {
    // T-07 left seat (257, 278): left-tag spans x 157..241, y
    // 268..288 — clear of its own label (starts x 270) and of the
    // dance-floor text (ends y 243).
    expect(
      nightTagPlacement(257, 278, MAP_W, MAP_H, STAGE, { x: 288, y: 278 }, [labelAt(288, 278), ...FEATURE_LABELS]),
    ).toBe("left");
  });

  it("top-centre seat moves right when above hits the stage and below hits its label (T-02 top)", () => {
    // T-02 top seat (225, 61): above hits the stage chip, below
    // lands on the "T-02" label (83..101). Left covers three dot
    // centres (T-01's top two + T-02's far top seat) — the re-probe
    // showed that placement printing over the dots and reading
    // cluttered. Right covers one (T-02's near top seat) and reads
    // clean, so right wins.
    const dots = [
      { x: 132, y: 61 }, // T-01 top seat — in the left box
      { x: 150, y: 67 }, // T-01 top-right seat — in the left box
      { x: 207, y: 67 }, // T-02 far top seat — in the left box
      { x: 243, y: 67 }, // T-02 near top seat — in the right box
    ];
    expect(
      nightTagPlacement(225, 61, MAP_W, MAP_H, STAGE, { x: 225, y: 92 }, [labelAt(225, 92), ...FEATURE_LABELS], dots),
    ).toBe("right");
  });

  it("hides when even the best side covers two or more dot centres", () => {
    // Same top-centre seat, but the right side is crowded too —
    // two dots in each side box — so there is no clear space.
    const dots = [
      { x: 150, y: 67 },
      { x: 207, y: 67 },
      { x: 243, y: 67 },
      { x: 280, y: 67 },
    ];
    expect(
      nightTagPlacement(225, 61, MAP_W, MAP_H, STAGE, { x: 225, y: 92 }, [labelAt(225, 92), ...FEATURE_LABELS], dots),
    ).toBe("hidden");
  });

  it("a dot merely grazed at its edge does not count (centre outside the box)", () => {
    // T-03 top seat (86, 161): the above-tag's left edge touches
    // T-01's bottom dot, but that dot's centre (132, 123) sits
    // above the tag's box (26..146 × 125..145) — the dot is grazed
    // at its bottom edge only, and above stays.
    expect(
      nightTagPlacement(86, 161, MAP_W, MAP_H, STAGE, { x: 86, y: 192 }, [labelAt(86, 192), ...FEATURE_LABELS], [{ x: 132, y: 123 }]),
    ).toBe("above");
  });

  it("bottom seat under the entrance text falls back left (T-05 bottom)", () => {
    // T-05 bottom seat (102, 421): below-tag (x 42..162) would
    // strike the entrance text (137..221), above lands on its own
    // label (381..399), left is clear (x 2..86, y 411..431).
    expect(
      nightTagPlacement(102, 421, MAP_W, MAP_H, STAGE, { x: 102, y: 390 }, [labelAt(102, 390), ...FEATURE_LABELS]),
    ).toBe("left");
  });

  it("hides only when no side is clear (boxed-in top-corner seat)", () => {
    // Seat (30, 30), table centre (30, 61): above leaves the map,
    // below lands on its own label (12..48 × 52..70), left leaves
    // the map, right runs into the stage chip.
    expect(
      nightTagPlacement(30, 30, MAP_W, MAP_H, STAGE, { x: 30, y: 61 }, [labelAt(30, 61), ...FEATURE_LABELS]),
    ).toBe("hidden");
  });

  it("a side blocked by the map edge falls back (right seat at the right edge)", () => {
    // Seat (331, 229), table centre (300, 229): right leaves the
    // map, above/below leave the map too (x1 391 > 358), left runs
    // into its own label (282..318 × 220..238) — hidden.
    expect(
      nightTagPlacement(331, 229, MAP_W, MAP_H, STAGE, { x: 300, y: 229 }, [labelAt(300, 229), ...FEATURE_LABELS]),
    ).toBe("hidden");
  });

  it("no table centre falls back to above-first (the old behaviour)", () => {
    expect(nightTagPlacement(200, 200, MAP_W, MAP_H, STAGE, null, [])).toBe("above");
    expect(nightTagPlacement(179, 61, MAP_W, MAP_H, STAGE, null, [])).toBe("below");
  });

  it("a long table's vertical label blocks the tag the same way", () => {
    // T-09 is a vertical long table: its label runs down the slab
    // (centre (179, 278) ±8×24). Its right-side seat (204, 278)
    // goes right — the outward side — while above/below/left would
    // all print across that vertical label (each crosses
    // x 171..187 inside y 254..302).
    const longLabel: NightTagRect = { x0: 171, y0: 254, x1: 187, y1: 302 };
    expect(
      nightTagPlacement(204, 278, MAP_W, MAP_H, STAGE, { x: 179, y: 278 }, [longLabel, ...FEATURE_LABELS]),
    ).toBe("right");
  });
});
