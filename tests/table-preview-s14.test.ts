/**
 * S-14 — table-only venue previews: the /events/new RSC payload
 * used to embed ~800 seat objects the picker never renders (458 kB
 * HTML). The server now sends table shapes + a seat count, and the
 * picker re-expands the FREE seats client-side. These tests prove
 * the round-trip is EXACT: expanding a slimmed layout reproduces
 * the full layout seat for seat — so the picker cards render
 * pixel-identical with no SeatMap change.
 */
import { describe, expect, it } from "vitest";
import { layoutTablesForVenue } from "@/lib/shared/venue-layout";
import { hallTypeLayout } from "@/features/seating";
import { expandTablePreviews, toTablePreviews } from "@/lib/shared/table-preview";

describe("S-14: table-only previews", () => {
  it("strips every seat object but keeps the count + geometry", () => {
    const full = layoutTablesForVenue({ layout: "round" });
    expect(full.length).toBeGreaterThan(0);
    const totalSeats = full.reduce((n, t) => n + t.seats.length, 0);
    expect(totalSeats).toBeGreaterThan(100);
    const slim = toTablePreviews(full);
    expect(slim.flatMap((t) => t.seats)).toEqual([]);
    expect(slim.reduce((n, t) => n + t.seatCount, 0)).toBe(totalSeats);
    // Geometry the map draws from — id/label/kind/x/y/vip — survives.
    for (let i = 0; i < full.length; i++) {
      expect(slim[i]?.id).toBe(full[i]?.id);
      expect(slim[i]?.label).toBe(full[i]?.label);
      expect(slim[i]?.kind).toBe(full[i]?.kind);
      expect(slim[i]?.x).toBe(full[i]?.x);
      expect(slim[i]?.y).toBe(full[i]?.y);
      expect(slim[i]?.vip).toBe(full[i]?.vip);
    }
    // The slim shape is JSON-small: no seat ids, statuses or hold fields.
    expect(JSON.stringify(slim)).not.toContain("heldByGuestId");
    expect(JSON.stringify(slim)).not.toContain("bookedByGuestId");
    expect(JSON.stringify(slim).length).toBeLessThan(JSON.stringify(full).length / 4);
  });

  it("expanding a slimmed layout reproduces the full layout exactly", () => {
    for (const layout of ["round", "cinema"] as const) {
      const full = layoutTablesForVenue({ layout });
      const roundTripped = expandTablePreviews(toTablePreviews(full));
      expect(roundTripped).toEqual(full);
    }
  });

  it("a hall-type venue (stored layout_json) round-trips too", () => {
    // A Gala venue carries its generated map on the row, not the
    // canonical round layout — the preview path is the same.
    const generated = hallTypeLayout("gala");
    const full = layoutTablesForVenue({ layout: "round", layoutJson: generated.tables });
    expect(expandTablePreviews(toTablePreviews(full))).toEqual(full);
  });

  it("a 300-seat hall (top of the ICP range) round-trips exactly — and the trim scales", () => {
    // The biggest event the product sells is ~300 guests. A stored
    // layout_json is the only path that holds that many seats (the
    // generator caps longs at 8), so the trim is proved at that size
    // with 15 long tables x 20 seats — the same function the page
    // calls, not a hand-built array.
    const specs = Array.from({ length: 15 }, (_, i) => ({
      label: `L-${String(i + 1).padStart(2, "0")}`,
      kind: "long" as const,
      x: 10 + (i % 5) * 20,
      y: 15 + Math.floor(i / 5) * 25,
      vip: i === 0,
      seats: 20,
    }));
    const full = layoutTablesForVenue({ layout: "round", layoutJson: specs });
    expect(full.reduce((n, t) => n + t.seats.length, 0)).toBe(300);
    expect(expandTablePreviews(toTablePreviews(full))).toEqual(full);
    // The trim gets BETTER with size: at 300 seats the slim shape
    // is a small fraction of the full one (the /events/new page is
    // what a host on mobile data loads to build that hall).
    const slimBytes = JSON.stringify(toTablePreviews(full)).length;
    const fullBytes = JSON.stringify(full).length;
    expect(slimBytes).toBeLessThan(fullBytes / 5);
    // The VIP flag — the crown the picker draws — survives the trim.
    expect(toTablePreviews(full)[0]?.vip).toBe(true);
  });

  it("a full layout passes through untouched (custom preview path)", () => {
    const full = layoutTablesForVenue({ layout: "round" });
    expect(expandTablePreviews(full)).toBe(full);
  });

  it("the expanded array is cached per input array (SeatMap memo)", () => {
    const slim = toTablePreviews(layoutTablesForVenue({ layout: "round" }));
    expect(expandTablePreviews(slim)).toBe(expandTablePreviews(slim));
  });
});
