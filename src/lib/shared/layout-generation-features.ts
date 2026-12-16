/**
 * Layout generation — feature boxes: stage, entrance, screen, auction,
 * dance floor, as first-class geometry for a spec / finished layout.
 * Split verbatim from layout-generation.ts; public API on the barrel.
 * layoutFeatures is exported for the validation sibling only.
 */
import type { HallSpec } from "./venue-parsing";
import type { HallFeature, TableSpec } from "@/lib/types";
import { DANCE_FLOOR_FEATURE, ENTRANCE_FEATURE, STAGE_FEATURE } from "@/lib/shared/hall-geometry";
import { tableOverlapsDanceFloor } from "./layout-generation-geometry";

export function layoutFeatures(danceFloor: boolean): HallFeature[] {
  const features = [STAGE_FEATURE, ENTRANCE_FEATURE];
  if (danceFloor) features.push(DANCE_FLOOR_FEATURE);
  return features;
}

/**
 * v2.24 — the spec's named features as first-class geometry
 * (parse-venue.ts parses them; until now the generator ignored
 * them, so a host who wrote "screen" or "auction area" never saw
 * either on any map, despite the parser comment claiming the
 * generator places them).
 *
 * - screen: a strip ABOVE the stage (the cabaret precedent: the
 *   screen sits over the stage, the stage below it), so the stage
 *   chip still renders — a screen overlapping the stage band would
 *   make SeatMap drop the stage chip (its fallback treats a band
 *   occupant as the top of the hall). The strip is y 2–5 and the
 *   stage compresses to y 5–9 (its full height is y 2–9): the first
 *   row's top edge is y 9.5, so nothing moves and a 30-table hall
 *   still fits — the rows never shift for a screen.
 * - auctionArea: the front corner opposite the stage (the gala
 *   precedent: front right, x 86–98); y 2–9, not the gala's y 2–10
 *   — the custom first row's top edge is y 9.5, so a zone ending at
 *   y 10 grazes it (the gate caught 0.3% at phone width).
 *   A stage on the right pushes the auction to the front left.
 * - stagePosition front/left/right: the stage bar anchors to the
 *   front, the left wall, or the right wall. "back" is NOT drawn:
 *   a stage at the back (by the entrance) would need the whole hall
 *   mirrored — rows face the stage — and this version draws one
 *   orientation only; the stage stays at the front (reported, not
 *   faked).
 * - entrancePosition centre/left/right: the entrance chip anchors
 *   to the bottom centre, the bottom left, or the bottom right.
 *   "back" is NOT drawn for the same reason (it would sit on the
 *   stage); the entrance stays at the bottom centre.
 */
export const SCREEN_FEATURE: HallFeature = { label: "SCREEN", x0: 30, x1: 70, y0: 2, y1: 5 };
export const AUCTION_FEATURE: HallFeature = { label: "AUCTION", x0: 86, x1: 98, y0: 2, y1: 9 };
export const AUCTION_FEATURE_LEFT: HallFeature = { label: "AUCTION", x0: 2, x1: 14, y0: 2, y1: 9 };

/** The stage box for a spec: position + the screen shift. */
export function stageFeatureFor(spec: HallSpec): HallFeature {
  const y0 = spec.screen ? 5 : 2;
  const y1 = 9;
  switch (spec.stagePosition) {
    case "left":
      return { label: "STAGE", x0: 2, x1: 58, y0, y1 };
    case "right":
      return { label: "STAGE", x0: 42, x1: 98, y0, y1 };
    // "back" falls through to the front — see the note above.
    default:
      return { label: "STAGE", x0: 22, x1: 78, y0, y1 };
  }
}

/** The entrance box for a spec: position along the bottom. */
export function entranceFeatureFor(spec: HallSpec): HallFeature {
  switch (spec.entrancePosition) {
    case "left":
      return { label: "ENTRANCE", x0: 2, x1: 28, y0: 94.5, y1: 98.5 };
    case "right":
      return { label: "ENTRANCE", x0: 72, x1: 98, y0: 94.5, y1: 98.5 };
    // "back" falls through to the centre — see the note above.
    default:
      return ENTRANCE_FEATURE;
  }
}

/**
 * The full feature list for a spec + whether its dance floor
 * survives (the same rule the generator proves: the spec asked for
 * one AND no table sits on it). The review preview, the generator
 * and the persisted venue all build from this one function, so the
 * three can never disagree.
 */
export function specFeatures(spec: HallSpec, danceFloor: boolean): HallFeature[] {
  const features = [stageFeatureFor(spec), entranceFeatureFor(spec)];
  if (danceFloor) features.push(DANCE_FLOOR_FEATURE);
  if (spec.screen) features.push(SCREEN_FEATURE);
  if (spec.auctionArea) {
    features.push(
      spec.stagePosition === "right" ? AUCTION_FEATURE_LEFT : AUCTION_FEATURE,
    );
  }
  return features;
}

/**
 * The features for a finished table list + the spec that drew it
 * (v2.24): the dance floor follows the TABLES (a map edit that
 * moves a table onto the floor removes it — the review preview's
 * rule), the rest follows the spec. Creation persists exactly this
 * list, so the live map shows what the host approved.
 */
export function featuresForLayout(spec: HallSpec, tables: TableSpec[]): HallFeature[] {
  const danceFloor =
    spec.danceFloor && !tables.some((t) => tableOverlapsDanceFloor(t));
  return specFeatures(spec, danceFloor);
}
