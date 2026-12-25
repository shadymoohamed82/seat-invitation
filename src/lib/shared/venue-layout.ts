/**
 * Venue layout resolution + preview tables (feature boundaries
 * row 5, slice 5D; plan E7/E8, D-5-8).
 *
 * The pure preview builders (specsToPreviewTables — the single
 * preview builder — demoLayoutTables, layoutTablesForVenue) move
 * here from the events hub: they are client-adjacent geometry, not
 * database reads, so they live in shared with layout-generation
 * adjacency and app pages import them directly (never behind the
 * events/seating server barrels — 1d lesson).
 *
 * resolveVenueLayout is dedupe D6: the one venue -> layout
 * resolution (stored custom map validated, legacy cinema rows,
 * canonical shape layout) behind changeEventVenue and
 * setEventSeating in the seating engine. Creation
 * (resolveEventCreation, Group A) adopted it in slice 5F — its
 * seatingOff branch stays in creation, which this resolver
 * deliberately does not know about.
 *
 * Pure leaf: no database, no feature imports.
 */
import { LAYOUTS, LEGACY_CINEMA_LAYOUT } from "@/lib/shared/demo-layout";
// Leaf imports, never the layout-generation barrel (CI513): the
// barrel re-exports the builder/geometry/hall-types graph, and a
// client consumer of this module (lazy HallStep, HallInviteMoment,
// sample seat step) would download all of it to draw preview
// tables. Preview + validation leaves are the whole need here.
import { layoutTablesToPreview } from "@/lib/shared/layout-generation-preview";
import { validateCustomLayout } from "@/lib/shared/layout-generation-validation";
import { normalizeLayoutGeometry } from "@/lib/shared/layout-check";
import type { LayoutKind, StoredLayoutKind, TableSpec, TableWithSeats } from "@/lib/types";

/**
 * A venue's stored layout, validated. A custom venue (v2.3)
 * carries its own generated map on the venue row: use it, after
 * validating it server-side (never trust stored coordinates
 * blindly — a corrupt layout_json must fail, not draw a broken
 * map). A stored "cinema" venue (pre-retirement, v2.23) rebuilds
 * its legacy rows A–H, so an existing cinema event can still
 * change venue back and forth; no picker offers that shape.
 * Throws `This hall cannot be drawn — …` on an invalid stored map.
 */
export function resolveVenueLayout(venue: {
  layout: StoredLayoutKind;
  layoutJson?: TableSpec[] | null;
}): TableSpec[] {
  const layout = normalizeLayoutGeometry(
    venue.layoutJson ??
      (venue.layout === "cinema" ? LEGACY_CINEMA_LAYOUT : LAYOUTS[venue.layout]),
  );
  if (venue.layoutJson) {
    const problems = validateCustomLayout(layout);
    if (problems.length > 0) {
      throw new Error(`This hall cannot be drawn — ${problems[0]}`);
    }
  }
  return layout;
}

/**
 * A venue's layout as preview tables with all seats FREE — what the
 * picker draws. Built-in venues use their shape's canonical layout;
 * a custom venue (v2.3) draws its stored generated map.
 */
export function layoutTablesForVenue(venue: {
  layout: StoredLayoutKind;
  layoutJson?: TableSpec[] | null;
}): TableWithSeats[] {
  if (venue.layoutJson) {
    return layoutTablesToPreview(venue.layoutJson);
  }
  // A stored "cinema" venue (pre-retirement) previews its legacy
  // rows — the picker never asks for one, but the preview must
  // still draw what the venue IS if it is ever rendered.
  if (venue.layout === "cinema") {
    return specsToPreviewTables(LEGACY_CINEMA_LAYOUT);
  }
  return demoLayoutTables(venue.layout);
}

/** Table specs as preview tables with all seats FREE. */
export function specsToPreviewTables(specs: TableSpec[]): TableWithSeats[] {
  return specs.map((spec, ti) => ({
    id: `demo-${spec.label}`,
    eventId: "",
    label: spec.label,
    kind: spec.kind,
    x: spec.x,
    y: spec.y,
    vip: spec.vip,
    // Same geometry contract as layoutTablesToPreview: a preview
    // that drops scale/orient/hPct/straight draws a different hall
    // from the one the booking engine and 3D twin use.
    scale: spec.scale,
    hPct: spec.hPct,
    orient: spec.orient,
    accessible: spec.accessible,
    displayName: spec.displayName,
    straight: spec.straight,
    seats: Array.from({ length: spec.seats }, (_, i) => ({
      id: `demo-${spec.label}-${i + 1}`,
      tableId: `demo-${spec.label}`,
      eventId: "",
      label: String(i + 1),
      status: "FREE" as const,
      heldByGuestId: null,
      holdExpiresAt: null,
      bookedByGuestId: null,
      tableLabel: spec.label,
      tableKind: spec.kind,
      tableVip: spec.vip,
      tableX: spec.x,
      tableY: spec.y,
    })),
  }));
}

/**
 * A layout as tables with all seats FREE — used by the venue picker so
 * the host sees the LAYOUT he is choosing (tables, stage, dance floor,
 * entrance), drawn from the same data the booking engine uses. No
 * photo is involved: the layout is the venue. The picker passes one
 * preview per venue, so the cards show genuinely different maps.
 */
export function demoLayoutTables(layout: LayoutKind = "round"): TableWithSeats[] {
  return specsToPreviewTables(LAYOUTS[layout]);
}
