/**
 * Worlds purity (Shady 2026-12-16): no hall from another world
 * inside a world, and the same hall under a different name/colour
 * pretending to be two halls is forbidden. Metropolitan and Garden
 * Terrace resolved to the Grand Hall's exact DEMO_LAYOUT; StepLook
 * also listed the hall-type halls (gala/garden/banquet) beside the
 * round venues because every venue row's layout is "round".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_VENUES, builtinVenueLayout } from "@/features/seating";
import { hallTypeLayout } from "@/lib/shared/layout-generation";
import { DEMO_LAYOUT } from "@/lib/shared/demo-layout";
import type { TableSpec } from "@/lib/types";

const signature = (tables: TableSpec[]) =>
  tables
    .map((t) => `${t.kind}:${Math.round(t.x * 10)}:${Math.round(t.y * 10)}:${t.seats}:${t.vip ? 1 : 0}`)
    .sort()
    .join("|");

function offeredLayout(id: string, hallType: string | null): TableSpec[] {
  if (hallType) return hallTypeLayout(hallType as never).tables;
  return builtinVenueLayout(id)?.tables ?? DEMO_LAYOUT;
}

describe("one hall = one map", () => {
  it("no two offered halls share the same table geometry", () => {
    const seen = new Map<string, string>();
    for (const venue of DEFAULT_VENUES) {
      const sig = signature(offeredLayout(venue.id, venue.hallType));
      expect(seen.get(sig), `${venue.id} duplicates ${seen.get(sig)}`).toBeUndefined();
      seen.set(sig, venue.id);
    }
    expect(seen.size).toBe(DEFAULT_VENUES.length);
  });

  it("each offered hall's drawn seats equal its stated capacity", () => {
    for (const venue of DEFAULT_VENUES) {
      const seats = offeredLayout(venue.id, venue.hallType).reduce((n, t) => n + t.seats, 0);
      expect(seats, venue.id).toBe(venue.capacity);
    }
  });

  it("StepLook never lists hall-type halls beside the round venues", () => {
    const src = readFileSync("src/components/new-event/StepLook.tsx", "utf8");
    expect(src).toContain("!venue.hallType");
    // Responsive: two columns on small tablets, three only when wide.
    expect(src).toContain("sm:grid-cols-2 lg:grid-cols-3");
    expect(src).not.toContain("sm:grid-cols-3");
  });
});
