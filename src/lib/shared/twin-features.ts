/**
 * Twin feature truth — ONE resolver for the 2D map and the 3D scene
 * (Wave 4 Slice 1, atlas W4-01 / twin A1).
 *
 * The bug this kills: the 2D map drew the dance floor only when the
 * venue listed one, while the 3D scene invented one whenever the
 * centre was clear (and always drew the default stage/entrance,
 * ignoring the venue's own). A guest who saw the photo met a
 * different hall in 3D. Now both renderers consume this resolver:
 * an element exists exactly when the venue's feature list says so,
 * at the listed geometry. The only fallback is the legacy hall
 * with NO feature list at all (pre-features venues), which keeps
 * the historical centre-clear rule in both views alike.
 *
 * Client-safe leaf (shared): SeatMap and Hall3D are client
 * components; never behind a server barrel.
 */
import { DANCE_FLOOR, ENTRANCE, STAGE } from "./hall-geometry";
import { tableOverlapsDanceFloor } from "./layout-generation";
import type { HallFeature, TableWithSeats } from "@/lib/types";

export interface TwinFeatures {
  isRowHall: boolean;
  /** Null = this hall has no stage to draw (never invent one). */
  stage: HallFeature | null;
  entrance: HallFeature | null;
  danceFloor: HallFeature | null;
  /** SCREEN / AUCTION / TREES / PATH / … — drawn as zones in both views. */
  extras: HallFeature[];
}

type Box = { x0: number; x1: number; y0: number; y1: number };
const overlaps = (a: Box, b: Box) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const asFeature = (label: string, b: Box): HallFeature => ({ label, ...b });

export function resolveTwinFeatures(
  tables: Pick<TableWithSeats, "label" | "kind" | "x" | "y" | "scale" | "hPct" | "orient">[],
  features: HallFeature[] | null | undefined,
): TwinFeatures {
  const isRowHall = tables.some((t) => t.kind === "row");
  // Row halls keep their bespoke stage/aisle chrome in 2D; the
  // feature list never adds a dance floor to them.
  const venueFeatures = !isRowHall && features ? features : null;
  if (!venueFeatures) {
    return {
      isRowHall,
      stage: asFeature("STAGE", STAGE),
      entrance: asFeature("ENTRANCE", ENTRANCE),
      danceFloor:
        !isRowHall && !tables.some((t) => tableOverlapsDanceFloor(t))
          ? asFeature("DANCE FLOOR", DANCE_FLOOR)
          : null,
      extras: [],
    };
  }
  // The venue's own STAGE/ENTRANCE replace the constants — and the
  // constants apply ONLY where the venue put nothing of its own. A
  // feature zone overlapping the stage band IS the top of the hall
  // (the Garden's COVERED AREA), not a stage with a chip on top.
  const stage =
    venueFeatures.find((f) => f.label === "STAGE") ??
    (venueFeatures.some((f) => overlaps(f, STAGE))
      ? null
      : asFeature("STAGE", STAGE));
  const entrance =
    venueFeatures.find((f) => f.label === "ENTRANCE") ??
    (venueFeatures.some((f) => overlaps(f, ENTRANCE))
      ? null
      : asFeature("ENTRANCE", ENTRANCE));
  return {
    isRowHall,
    stage,
    entrance,
    danceFloor: venueFeatures.find((f) => f.label === "DANCE FLOOR") ?? null,
    extras: venueFeatures.filter(
      (f) => f.label !== "STAGE" && f.label !== "ENTRANCE" && f.label !== "DANCE FLOOR",
    ),
  };
}
