/**
 * Design-lead slice 2: photography (own imagery, budget, fallback),
 * live template previews, Cmd+K host-only, night data-viz from real
 * stats, envelope physics. Source pins + pure-helper behaviour.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { donutSegments, mealBars, segmentDash } from "@/components/dashboard/night-viz";
import { filterPalette } from "@/components/host-menu/CommandPalette";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("imagery: own, budgeted, never in DB, graceful fallback", () => {
  it("ten persona+occasion photos exist, each <=220KB, set <=1.6MB", () => {
    let total = 0;
    for (const name of [
      "weddings", "halls", "conferences", "companies",
      "engagement", "katb-kitab", "henna",
      "birthday", "graduation", "baby-shower",
    ]) {
      const bytes = fs.statSync(path.join(process.cwd(), `public/imagery/${name}.jpg`)).size;
      expect(bytes).toBeLessThanOrEqual(220 * 1024);
      total += bytes;
    }
    expect(total).toBeLessThanOrEqual(1600 * 1024);
  });
  it("licence doc records provenance; photo layers over SVG fallback", () => {
    const doc = read("docs/imagery-licences.md");
    expect(doc).toContain("own generated");
    expect(doc).toContain("never");
    const photo = read("src/components/design/PersonaPhoto.tsx");
    expect(photo).toContain("Atmosphere");
    expect(photo).toContain("next/image");
    expect(photo).not.toMatch(/https?:\/\//);
  });
  it("doors + hero + gallery band use photography", () => {
    expect(read("src/components/PersonaCards.tsx")).toContain("PersonaPhoto");
    expect(read("src/app/page.tsx")).toContain("PersonaPhoto");
    expect(read("src/app/templates/page.tsx")).toContain("PersonaPhoto");
  });
});

describe("live template previews", () => {
  it("gallery renders live cards in each occasion world + sample", () => {
    const card = read("src/components/templates/TemplateLiveCard.tsx");
    // Ceremony slice B: human occasion language, no internal badges.
    expect(card).toContain("occasionWorld");
    expect(card).not.toContain("starterChips");
    expect(card).toContain("samplePreviewBadge");
    expect(card).toContain("PersonaPhoto");
    expect(read("src/app/templates/page.tsx")).toContain("TemplateLiveCard");
  });
});

describe("Cmd+K host-only", () => {
  it("palette filters labels, mounts in host menu only", () => {
    const items = [
      { id: "guests", label: "Guests", href: "#dashboard-guests" },
      { id: "settings", label: "Settings", href: "/settings" },
    ];
    expect(filterPalette(items, "gue")).toEqual([items[0]]);
    expect(filterPalette(items, "")).toEqual(items);
    expect(read("src/components/host-menu/HostMenu.tsx")).toContain("CommandPalette");
    // Guest + door surfaces never mount it.
    for (const f of ["src/components/InviteFlow.tsx", "src/app/door/page.tsx", "src/app/checkin/page.tsx"])
      expect(read(f)).not.toContain("CommandPalette");
  });
});

describe("night viz math (real stats only)", () => {
  it("donut fractions sum to 1 and starts accumulate", () => {
    const segs = donutSegments([
      { key: "confirmed", value: 60 },
      { key: "pending", value: 30 },
      { key: "declined", value: 10 },
    ]);
    expect(segs.map((s) => s.fraction)).toEqual([0.6, 0.3, 0.1]);
    expect(segs[2].start).toBeCloseTo(0.9);
    expect(segmentDash(segs[0], 52).dash).toContain(" ");
  });
  it("zero invited is safe; meal bars sort + scale", () => {
    expect(donutSegments([{ key: "a", value: 0 }])[0].fraction).toBe(0);
    expect(mealBars({ Beef: 10, Fish: 20, None: 0 })).toEqual([
      { name: "Fish", count: 20, pct: 100 },
      { name: "Beef", count: 10, pct: 50 },
    ]);
  });
  it("viz is labelled, not colour-only", () => {
    const viz = read("src/components/dashboard/NightViz.tsx");
    expect(viz).toContain("sr-only");
    expect(viz).toContain("aria-label");
  });
});

describe("envelope physics + motion", () => {
  it("flap rotates in 3D with spring; reduced motion stills it", () => {
    const css = read("src/components/wedding-film/wedding-film.module.css");
    expect(css).toContain("perspective");
    expect(css).toContain("rotateX");
    expect(css).toContain("prefers-reduced-motion");
  });
  it("new keys exist in both languages (purity by construction)", () => {
    for (const f of ["src/lib/i18n/en.ts", "src/lib/i18n/ar.ts"])
      for (const k of ["commandPaletteOpen", "commandPaletteTitle", "nightVizTitle", "nightVizMeals"])
        expect(read(f)).toContain(k);
  });
});
