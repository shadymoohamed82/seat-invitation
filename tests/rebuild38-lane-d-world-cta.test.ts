/**
 * Rebuild38 lane D — guest primaries wear the invitation world.
 * Pins: (1) worldCtaPair clears WCAG AA 4.5:1 for every wedding
 * design theme (light + dark-derived) and the default theme;
 * (2) no guest step with a theme paints its primary with the
 * platform lime classes (btn-primary / night-cta-gold) — template
 * worlds are independent of platform identity; state screens
 * with no event/world known (InviteFlowStates) are the named
 * exception; (3) door viewfinder is portrait-square for QR.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { contrastRatio, normalizeHex, worldCtaPair } from "@/components/invite/world-cta";
import { DEFAULT_EVENT_THEME, toDarkTheme } from "@/lib/types";
import { WEDDING_DESIGNS, designThemeFor } from "@/lib/shared/wedding-design";

describe("world CTA contrast", () => {
  it("default theme light + dark clear AA", () => {
    for (const t of [DEFAULT_EVENT_THEME, toDarkTheme(DEFAULT_EVENT_THEME)]) {
      const { background, color } = worldCtaPair(t);
      expect(contrastRatio(background, color)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("every wedding design, light + dark, clears AA", () => {
    expect(WEDDING_DESIGNS.length).toBeGreaterThan(0);
    for (const d of WEDDING_DESIGNS) {
      for (const base of [DEFAULT_EVENT_THEME, toDarkTheme(DEFAULT_EVENT_THEME)]) {
        const { background, color } = worldCtaPair(designThemeFor(d.id, base));
        expect(contrastRatio(background, color), d.id).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("host-typed colours are normalised: trim, short hex, alpha, junk", () => {
    expect(normalizeHex("  #C8F542 ")).toBe("#c8f542");
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("abc")).toBe("#aabbcc");
    expect(normalizeHex("#11223344")).toBe("#112233");
    expect(normalizeHex("not-a-colour")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    // Stored theme JSON is runtime data, not the TS type: missing,
    // null and non-string colours are "not a colour", never a throw.
    for (const hostile of [undefined, null, 0, 0xc8f542, true, {}, [], ["#fff"],
      { toString: () => "#ffffff" }, Number.NaN]) {
      expect(normalizeHex(hostile)).toBeNull();
    }
    for (const goldDeep of [" #c8f542 ", "#fff", " #000 ", "junk", ""]) {
      const pair = worldCtaPair({ ...DEFAULT_EVENT_THEME, goldDeep, gold: goldDeep,
        bg: " #fff ", surface: "junk", ink: " #111 " });
      expect(pair.background, goldDeep).toMatch(/^#[0-9a-f]{6}$/);
      expect(pair.color, goldDeep).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrastRatio(pair.background, pair.color), goldDeep).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("partial/hostile themes still clear AA and never throw", () => {
    const hostileThemes = [
      undefined, null, {},
      { goldDeep: undefined, gold: null, bg: 42, surface: {}, ink: [] },
      { goldDeep: { toString: () => "#ffffff" }, gold: true, bg: null },
    ] as const;
    for (const theme of hostileThemes) {
      const pair = worldCtaPair(theme as never);
      expect(pair.background).toMatch(/^#[0-9a-f]{6}$/);
      expect(pair.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrastRatio(pair.background, pair.color)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(undefined, null)).toBe(1);
    expect(contrastRatio("#ffffff", undefined)).toBeGreaterThan(1);
  });
  it("hostile accents still clear AA", () => {
    for (const goldDeep of ["#c8f542", "#ffffff", "#000000", "#f5d90a", "#7c3aed"]) {
      const { background, color } = worldCtaPair({ ...DEFAULT_EVENT_THEME, goldDeep, gold: goldDeep });
      expect(contrastRatio(background, color), goldDeep).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("no platform lime inside guest worlds", () => {
  const themed = [
    "InviteScreen", "ConfirmStep", "HallStep", "ChangeStep",
    "EntryCard", "HallInviteMoment", "StatusScreens", "GuestAsk",
  ];
  for (const name of themed) {
    it(`${name} primary is world-painted`, () => {
      const src = readFileSync(`src/components/invite/${name}.tsx`, "utf8");
      expect(src).not.toMatch(/className=(?:"|`)[^"`]*\b(btn-primary|night-cta-gold)\b/);
      expect(src).toContain("worldCtaStyle(theme)");
    });
  }
  it("door viewfinder is portrait for QR, video on wide", () => {
    const src = readFileSync("src/components/door/door-scan-sections.tsx", "utf8");
    expect(src).toContain("aspect-square max-h-[62dvh]"); // Design40 door canvas owns the screen
    expect(src).toContain("sm:aspect-video");
  });
});
