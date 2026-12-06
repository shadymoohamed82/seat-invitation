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
  yourSeatTagHidden,
} from "@/components/SeatMap";
import { STAGE } from "@/lib/layout";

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
