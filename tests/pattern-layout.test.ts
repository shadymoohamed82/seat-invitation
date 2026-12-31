/**
 * S6 per-pattern guest layout recomposition.
 *
 * Shady 2026-12-15: templates all the same shape under different
 * names = failure. S3 carried shape.layout to guests but no guest
 * surface read it — every pattern got the same composition,
 * recoloured. These pins: each of the 8 layouts resolves to a
 * genuinely different composition, the house look stays the
 * fallback, and every guest/preview surface consumes it without
 * leaking pattern id, price, lock or mascot.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GUEST_LAYOUTS,
  compositionAxes,
  guestCompositionFor,
} from "@/lib/shared/guest-layout";
import { catalogueGuestDesign } from "@/lib/shared/guest-design";
import { DESIGN_PATTERNS } from "@/lib/agent-design";

const read = (p: string) =>
  readFileSync(join(process.cwd(), p), "utf8");

describe("guest composition descriptor", () => {
  it("resolves every pattern layout the catalogue/agent can emit", () => {
    const layouts = new Set(DESIGN_PATTERNS.map((p) => p.layout));
    expect(layouts.size).toBe(8);
    for (const layout of layouts) {
      const c = guestCompositionFor({
        theme: {} as never,
        shape: {
          ritual: "x", layout, motif: "x",
          nameStyle: "serif", seal: "round", groundTone: "light",
        },
      });
      expect(c, layout).not.toBeNull();
      expect(c!.layout).toBe(layout);
    }
    expect([...GUEST_LAYOUTS].sort()).toEqual([...layouts].sort());
  });

  it("every pair of layouts differs on at least 4 composition axes", () => {
    const all = GUEST_LAYOUTS.map((l) => compositionAxes(l));
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const diff = Object.keys(all[i]).filter(
          (k) => all[i][k as keyof typeof all[number]] !==
            all[j][k as keyof typeof all[number]],
        );
        expect(
          diff.length,
          `${GUEST_LAYOUTS[i]} vs ${GUEST_LAYOUTS[j]}: ${diff}`,
        ).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("alignments and seal placements genuinely vary", () => {
    const axes = GUEST_LAYOUTS.map((l) => compositionAxes(l));
    expect(new Set(axes.map((a) => a.align)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(axes.map((a) => a.seal)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(axes.map((a) => a.photo)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(axes.map((a) => a.divider)).size)
      .toBeGreaterThanOrEqual(5);
  });

  it("house fallback: no design or unknown layout -> null", () => {
    expect(guestCompositionFor(null)).toBeNull();
    expect(guestCompositionFor(undefined)).toBeNull();
    expect(guestCompositionFor({
      theme: {} as never,
      shape: {
        ritual: "x", layout: "future-layout", motif: "x",
        nameStyle: "serif", seal: "round", groundTone: "light",
      },
    })).toBeNull();
  });

  it("catalogue designs recompose in their own layouts", () => {
    expect(guestCompositionFor(catalogueGuestDesign("arch-ivory"))?.layout)
      .toBe("centered-arch");
    expect(guestCompositionFor(catalogueGuestDesign("garden-dusk"))?.layout)
      .toBe("letter-column");
    expect(guestCompositionFor(catalogueGuestDesign("quiet-line"))?.layout)
      .toBe("editorial-grid");
    expect(guestCompositionFor(catalogueGuestDesign("winter-arch"))?.layout)
      .toBe("night-arch");
    expect(guestCompositionFor(catalogueGuestDesign(null))).toBeNull();
  });

  it("descriptor carries no pattern id, price or lock", () => {
    for (const layout of GUEST_LAYOUTS) {
      const keys = Object.keys(compositionAxes(layout)).join(" ");
      expect(keys).not.toMatch(/pattern|price|lock|plan|tier/i);
    }
  });
});

describe("guest surfaces consume the composition", () => {
  const surfaces: Array<[string, string]> = [
    ["wedding ceremony", "src/components/invite/WeddingCeremony.tsx"],
    ["occasion ceremony", "src/components/invite/OccasionCeremony.tsx"],
    ["occasion sections",
      "src/components/invite/OccasionCeremonySections.tsx"],
    ["wedding film", "src/components/wedding-film/WeddingFilmSection.tsx"],
    // S-B: studio preview delegates to the real renderer
    // (occasion ceremony / wedding film above), no own markup.
    ["direction card", "src/lib/design-direction-card.tsx"],
  ];
  for (const [name, path] of surfaces) {
    it(`${name} stamps data-layout from the composition`, () => {
      const src = read(path);
      expect(src).toContain("guestCompositionFor");
      expect(src).toContain("data-layout");
      // Invite35: the wedding ceremony's layout dress is its
      // world module; the other surfaces keep pattern-layout.
      if (name === "wedding ceremony") {
        expect(src).toContain("wedding-ceremony.module.css");
      } else {
        expect(src).toContain("pattern-layout");
      }
    });
  }

  it("studio preview delegates composition to the real renderer (S-B)", () => {
    const src = read("src/components/studio/StudioPreview.tsx");
    expect(src).toContain("OccasionCeremony");
    expect(src).toContain("WeddingCeremony");
    expect(src).not.toContain("data-layout");
  });

  it("house look: data-layout is conditional, never always-on", () => {
    for (const [, path] of surfaces) {
      const src = read(path);
      expect(src, path).toMatch(/data-layout=\{[^}]*\?\? undefined\}|data-layout=\{composition\?\.layout\}/);
    }
  });

  it("no mascot, pattern id or internal copy on guest faces", () => {
    for (const path of [
      "src/components/invite/WeddingCeremony.tsx",
      "src/components/invite/OccasionCeremony.tsx",
      "src/components/wedding-film/WeddingFilmSection.tsx",
    ]) {
      const src = read(path);
      expect(src, path).not.toMatch(/teddy|mascot/i);
      expect(src, path).not.toContain("patternId");
      expect(src, path).not.toMatch(/no QR|\bprice\b|\block\b/i);
    }
  });

  it("pattern CSS recomposes card, seal, names, photo, sections per layout", () => {
    const css = read(
      "src/components/invite/pattern-layout.module.css");
    for (const layout of GUEST_LAYOUTS) {
      if (layout === "centered-arch") continue; // house composition
      expect(css, layout).toContain(`[data-layout="${layout}"]`);
    }
    for (const part of ["card", "seal", "names", "photo", "section",
      "cover", "divider"]) {
      expect(css, part).toContain(`[data-part="${part}"]`);
    }
    // RTL mirrors via logical properties, never physical left/right
    // placement for start/end compositions.
    expect(css).toMatch(/margin-inline|inset-inline|border-start/);
    expect(css).not.toMatch(/\[data-layout[^\]]*\][^{]*\{[^}]*\bleft\s*:/);
  });
});
