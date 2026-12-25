/**
 * Design46 lane C — guest label readability + token migration.
 *
 * Labels: no 9/10px guest text remains in the SeatMap / Hall3D
 * label files. Orientation + feature + table labels are 12px;
 * the two 11px exceptions are width-gated (extra-feature zones
 * render only when featureLabelFits proves the word fits at
 * 11px; the row-hall stage carries a two-word label in a 56%
 * box and wraps). State is never colour-only: the legend keeps
 * its words, readouts keep their seat-count unit.
 *
 * Colour: raw theme gold as small text was ~2.25:1 on a light
 * hall. Gold label ink = gold mixed 60% toward the theme ink —
 * proven >= 4.5:1 (AA normal text) on bg and surface for every
 * venue, light and dark-derived. Orientation pills are theme
 * ink on theme surface (gold demoted to the hairline — the 10%
 * accent), also proven. Atmosphere scenes derive from
 * OCCASION_WORLDS where the field IS the world token; divergent
 * art palettes (engagement/birthday/graduation) stay literal so
 * no world is recoloured.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, mixHex, toDarkTheme } from "@/lib/types";
import { DEFAULT_VENUES } from "@/features/seating";
import { OCCASION_WORLDS } from "@/lib/shared/occasion-worlds";
import { featureLabelFits } from "@/lib/shared/seat-pixels";
import React from "react";
import { renderToString } from "react-dom/server";
import Atmosphere from "@/components/design/Atmosphere";

Object.assign(globalThis, { React });

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

const LABEL_FILES = [
  "src/components/SeatMap.tsx",
  "src/components/seat-map/SeatMapChrome.tsx",
  "src/components/seat-map/SeatMapTables.tsx",
  "src/components/hall3d/Hall3DView.tsx",
];

describe("design46 guest labels: readable floor, words not colour-only", () => {
  it("no 9px or 10px text remains in SeatMap/Hall3D label files", () => {
    for (const f of LABEL_FILES) {
      expect(read(f), f).not.toMatch(/text-\[(9|10)px\]/);
    }
  });

  it("orientation, feature and table labels are 12px (text-xs)", () => {
    const seatMap = read(LABEL_FILES[0]);
    const chrome = read(LABEL_FILES[1]);
    const tables = read(LABEL_FILES[2]);
    const hall3d = read(LABEL_FILES[3]);
    // SeatMap zoom chips + path entrance label; Hall3D chips.
    expect(seatMap.match(/text-xs font-bold/g)?.length).toBeGreaterThanOrEqual(3);
    expect(hall3d.match(/text-xs font-bold/g)?.length).toBe(2);
    // Stage / dance floor / entrance zones.
    expect(chrome.match(/text-xs/g)?.length).toBeGreaterThanOrEqual(3);
    // Table identifiers (row, long, round).
    expect(tables.match(/text-xs font-bold leading-none tabular-nums/g)?.length).toBe(3);
  });

  it("the feature label is width-gated at the rendered 12px, not hopeful", () => {
    const chrome = read(LABEL_FILES[1]);
    // Final-A 12px floor: extra-feature label renders only when
    // it fits AT 12px (the size it actually renders).
    expect(chrome).toContain("mapWidth, 12)");
    expect(chrome).not.toContain("text-[11px]");
    // At a 326px phone map an AUCTION zone (12% = 39px) still
    // hides its label; a wide zone shows it.
    expect(featureLabelFits("AUCTION", 12, 326, 12)).toBe(false);
    expect(featureLabelFits("SCREEN", 30, 326, 12)).toBe(true);
    // Row-hall stage label wraps inside its box instead of shrinking.
    expect(chrome).toContain('text-xs leading-tight caps');
  });

  it("legend and readouts keep words + units beside colour", () => {
    const chrome = read(LABEL_FILES[1]);
    for (const key of ["dict.free", "dict.booked", "dict.seatStateHeld", "dict.vipReserved"]) {
      expect(chrome).toContain(key);
    }
    expect(chrome).toContain("dict.capacitySeats.replace");
    const hall3d = read(LABEL_FILES[3]);
    expect(hall3d).toContain("dict.capacitySeats.replace");
    expect(hall3d).toContain("dict.hallYourSeat.replace");
  });

  it("390px fit: ENTRANCE at 12px caps fits its 26% box on a 326px map", () => {
    // 8 glyphs, ~0.62em average + 0.25em tracking at 12px.
    const textPx = 8 * (0.62 + 0.25) * 12;
    expect(textPx).toBeLessThanOrEqual(0.26 * 326);
    // Table label T-01 at 12px tabular fits a 15% round-table box.
    expect(4 * 0.6 * 12 + 4 * 0.05 * 12).toBeLessThanOrEqual(0.15 * 326);
  });
});

describe("design46 label colour: AA on every venue, light and dark", () => {
  for (const venue of DEFAULT_VENUES) {
    for (const [mode, theme] of [
      ["light", venue.theme],
      ["dark", toDarkTheme(venue.theme)],
    ] as const) {
      it(`${venue.id} ${mode}: gold label ink and pill ink clear 4.5:1`, () => {
        const goldInk = mixHex(theme.gold, theme.ink, 0.6);
        expect(contrastRatio(goldInk, theme.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(goldInk, theme.surface)).toBeGreaterThanOrEqual(4.5);
        // Orientation pill: theme ink on theme surface.
        expect(contrastRatio(theme.ink, theme.surface)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("label files use the proven mixes, not raw gold text", () => {
    expect(read(LABEL_FILES[0])).toContain("mixHex(theme.gold, theme.ink, 0.6)");
    expect(read(LABEL_FILES[1])).toContain("mixHex(theme.gold, theme.ink, 0.6)");
    // Raw gold as a text colour is gone (theme.goldDeep on the
    // aria-hidden ◆ marker is a graphic, not label text).
    expect(read(LABEL_FILES[0])).not.toMatch(/color: theme\.gold[,}]/);
    expect(read(LABEL_FILES[3])).not.toMatch(/color: theme\.gold[,}]/);
  });
});

describe("design46 token migration: Atmosphere derives, art stays art", () => {
  const atmo = read("src/components/design/Atmosphere.tsx");

  it("exact world fields derive from OCCASION_WORLDS (one palette truth)", () => {
    expect(atmo).toContain('from "@/lib/shared/occasion-worlds"');
    for (const key of ["wedding", "conference", "katb-kitab", "henna", "baby-shower"]) {
      expect(atmo).toContain(`worldScene("${key}"`);
    }
    // The migrated values were exact matches — derivation cannot
    // recolour: wedding ground/soft/ink/accent are the world tokens.
    const w = OCCASION_WORLDS.wedding.palette;
    expect([w.ground, w.soft, w.ink, w.accent]).toEqual([
      "#FBF7EE", "#F1E6CF", "#2E2118", "#8A651F",
    ]);
    // No migrated hex literal remains for the derived scenes.
    for (const hex of ["#fbf7ee", "#f1e6cf", "#2e2118", "#8a651f", "#f6f5f1", "#31556e", "#4a1220", "#d9a441", "#f2f6f4", "#4a7260"]) {
      expect(atmo.toLowerCase()).not.toContain(hex);
    }
  });

  it("divergent art palettes stay literal — no world recoloured", () => {
    // Engagement copper, birthday terracotta, graduation brass
    // differ in hue from their world accents; migrating them
    // would recolour the world, so they remain named art.
    for (const hex of ["#9e5426", "#b34e1f", "#85621f"]) {
      expect(atmo).toContain(hex);
    }
    expect(OCCASION_WORLDS.engagement.palette.accent).not.toBe("#9E5426");
    expect(OCCASION_WORLDS.birthday.palette.accent).not.toBe("#B34E1F");
    expect(OCCASION_WORLDS.graduation.palette.accent).not.toBe("#85621F");
  });

  it("derived scenes render with the exact world colours (no recolour)", () => {
    const weddings = renderToString(React.createElement(Atmosphere, { persona: "weddings" }));
    expect(weddings).toContain('stop-color="#FBF7EE"');
    expect(weddings).toContain('stop-color="#F1E6CF"');
    expect(weddings).toContain("#8A651F");
    const henna = renderToString(React.createElement(Atmosphere, { persona: "henna" }));
    expect(henna).toContain('stop-color="#5E1B2C"');
    expect(henna).toContain('stop-color="#4A1220"');
    // Divergent art keeps its own accent in the render too.
    const birthday = renderToString(React.createElement(Atmosphere, { persona: "birthday" }));
    expect(birthday).toContain("#b34e1f");
  });

  it("held tone has one definition; path dot uses the ivory token", () => {
    const dot = read("src/components/seat-map/seat-dot.tsx");
    const chrome = read(LABEL_FILES[1]);
    expect(dot).toContain('export const HELD_TONE = "#A08A5A"');
    expect(chrome).toContain("mixHex(HELD_TONE, theme.ink, 0.2)");
    expect(chrome).not.toContain("#A08A5A");
    expect(read(LABEL_FILES[0])).toContain('fill: "var(--brand-ivory)"');
    expect(read(LABEL_FILES[0])).not.toContain("#F5EEDD");
  });
});
