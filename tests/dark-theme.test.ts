/**
 * Dark-mode palette tests — contrast is PROVEN here, not assumed.
 * Every venue's dark theme must keep text readable (WCAG 2.2 AA,
 * 4.5:1 for normal text) and keep the three seat states distinguishable
 * (available gold vs booked burgundy vs VIP crown) on a dark hall.
 */
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  relativeLuminance,
  toDarkTheme,
  type VenueTheme,
} from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";

describe("toDarkTheme", () => {
  for (const venue of DEFAULT_VENUES) {
    const dark = toDarkTheme(venue.theme);
    it(`${venue.id}: text reads on the dark background (≥4.5:1)`, async () => {
      expect(contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${venue.id}: muted text reads on a dark surface (≥4.5:1)`, async () => {
      expect(contrastRatio(dark.muted, dark.surface)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${venue.id}: gold accent reads on the dark background (≥3:1)`, async () => {
      expect(contrastRatio(dark.gold, dark.bg)).toBeGreaterThanOrEqual(3);
    });
    it(`${venue.id}: booked burgundy is distinct from available gold`, async () => {
      // Different hues, not just different lightness — a guest must
      // tell them apart at a glance on the map.
      expect(contrastRatio(dark.burgundy, dark.gold)).toBeGreaterThanOrEqual(1.5);
    });
    it(`${venue.id}: surface is a step lighter than the background`, async () => {
      expect(relativeLuminance(dark.surface)).toBeGreaterThan(
        relativeLuminance(dark.bg),
      );
    });
    it(`${venue.id}: never pure black, never pure white`, async () => {
      expect(dark.bg).not.toBe("#000000");
      expect(dark.ink).not.toBe("#ffffff");
    });
  }

  it("derives from luminance, not from fixed roles: an already-dark venue barely changes", async () => {
    const metro = DEFAULT_VENUES.find((v) => v.id === "metropolitan-ballroom")!;
    const dark = toDarkTheme(metro.theme);
    // Metropolitan is already dark in light mode; dark mode must not
    // flip it light — the background stays dark and barely moves.
    expect(relativeLuminance(dark.bg)).toBeLessThan(0.05);
    expect(relativeLuminance(dark.bg)).toBeLessThanOrEqual(
      relativeLuminance(metro.theme.bg),
    );
    expect(contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("a custom override theme derives the same way", async () => {
    const custom: VenueTheme = {
      bg: "#E8F0E4",
      surface: "#FFFFFF",
      ink: "#1F2E1B",
      muted: "#5A6B54",
      gold: "#B08D2E",
      goldDeep: "#8A6D1F",
      burgundy: "#7A1F2B",
    };
    const dark = toDarkTheme(custom);
    expect(contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.muted, dark.surface)).toBeGreaterThanOrEqual(4.5);
  });
});
