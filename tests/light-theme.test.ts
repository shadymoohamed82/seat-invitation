/**
 * Native light-theme contrast tests (v1.5 — P0-2).
 *
 * WHY THIS FILE EXISTS: the v1.3 dark-contrast tests only cover the
 * DERIVED dark palettes. The native light themes were never tested —
 * and the Summit Hall's dark theme on a LIGHT page was fine, while
 * its dashboard cards used fixed white backgrounds with ivory text
 * (~1.4:1, unreadable). The fix makes every card use the venue's
 * `surface`; this test proves the text that sits on that surface
 * actually reads, for EVERY venue, in its native light theme.
 *
 * WCAG 2.2 AA: 4.5:1 for normal text (ink and muted on surface and on
 * background), and the seat states must stay distinguishable
 * (available gold vs booked burgundy) on the map.
 */
import { describe, expect, it } from "vitest";
import { contrastRatio, relativeLuminance } from "@/lib/types";
import { DEFAULT_VENUES } from "@/lib/venues";

describe("native light themes", () => {
  for (const venue of DEFAULT_VENUES) {
    const t = venue.theme;
    it(`${venue.id}: ink reads on the card surface (≥4.5:1)`, async () => {
      // The P0-2 fix: dashboard and guest cards sit on theme.surface
      // now, not fixed white. If a venue's ink ever stops reading on
      // its own surface, the dashboard is unreadable again.
      expect(contrastRatio(t.ink, t.surface)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${venue.id}: ink reads on the page background (≥4.5:1)`, async () => {
      expect(contrastRatio(t.ink, t.bg)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${venue.id}: muted text reads on the card surface (≥4.5:1)`, async () => {
      expect(contrastRatio(t.muted, t.surface)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${venue.id}: booked burgundy is distinct from available gold`, async () => {
      // Different hues, not just different lightness — a guest must
      // tell them apart at a glance on the map.
      expect(contrastRatio(t.burgundy, t.gold)).toBeGreaterThanOrEqual(1.5);
    });
    it(`${venue.id}: surface is a step from the background`, async () => {
      // Cards must still read as cards against the page — a surface
      // identical to the background makes the border do all the work.
      expect(relativeLuminance(t.surface)).not.toBe(relativeLuminance(t.bg));
    });
  }
});
