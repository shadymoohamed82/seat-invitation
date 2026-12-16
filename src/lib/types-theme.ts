/**
 * Theme colour derivation — extracted verbatim from src/lib/types.ts
 * (check11 slice A, god-file ratchet). Pure data + math, client-safe;
 * types.ts re-exports every symbol, so callers are unchanged.
 */
import type { VenueTheme } from "./types";

/** Parse "#RRGGBB" into 0–255 channels. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Linear mix of two hex colours: t=0 gives a, t=1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

/** WCAG relative luminance (0–1) for a hex colour. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The eyebrow gold for a venue theme (Wave 1 a11y): the venue's own
 * gold, deepened (light background) or lightened (dark background)
 * in small hue-preserving steps until it reads at AA (≥4.75:1, a
 * margin over the 4.5 bar) on the theme's real background. The raw
 * gold #C9A227 is 2.25:1 on paper — beautiful as a solid, unreadable
 * as 11px text — while a fixed deep gold would vanish on the dark
 * venues (Metropolitan #14100D) in light mode and would erase an
 * organizer accent. Deriving from theme.gold keeps the venue/accent
 * hue and passes on every background; on a dark venue the gold
 * already passes and is returned untouched.
 */
export function eyebrowGold(theme: VenueTheme): string {
  if (contrastRatio(theme.gold, theme.bg) >= 4.75) return theme.gold;
  const toward =
    relativeLuminance(theme.bg) > relativeLuminance(theme.gold)
      ? "#000000"
      : "#FFFFFF";
  for (let t = 0.025; t <= 1; t += 0.025) {
    const candidate = mixHex(theme.gold, toward, t);
    if (contrastRatio(candidate, theme.bg) >= 4.75) return candidate;
  }
  // Mid-tone background where neither direction reaches the margin:
  // the stronger of black/white is the honest maximum.
  return contrastRatio("#000000", theme.bg) >=
    contrastRatio("#FFFFFF", theme.bg)
    ? "#000000"
    : "#FFFFFF";
}

/**
 * Derive a venue's dark-mode palette from its light palette.
 *
 * Researched dark-mode rules (Material Design / WCAG 2.2):
 * - Never pure black (#000) — halation makes text edges shimmer; the
 *   darkest surface here is the venue's own dark tone, deepened 8%.
 * - Never pure white text — the light tone is used as-is (all four
 *   venues' light tones are warm off-whites, ~#F5EEDD–#FAF6EF).
 * - Depth comes from lightness, not shadow (shadows don't read on
 *   dark): surface is one step lighter than the background.
 * - Brand colours are lightened slightly for dark backgrounds so the
 *   gold accent still reads as gold, not neon; burgundy is lightened
 *   more, because dark red on a dark background is invisible.
 * - Luminance-aware: the darker of (bg, ink) becomes the background,
 *   the lighter becomes the text — so the already-dark venues
 *   (Metropolitan, Summit) barely change, and the light venues
 *   (Grand Hall, Garden Terrace) invert cleanly while keeping their
 *   own hues. The venue's identity survives the switch.
 * - Contrast is proven, not assumed: tests/dark-theme.test.ts asserts
 *   ≥4.5:1 for text on background and muted text on surface, for
 *   every venue.
 */
export function toDarkTheme(theme: VenueTheme): VenueTheme {
  const darkBg = relativeLuminance(theme.bg) <= relativeLuminance(theme.ink)
    ? mixHex(theme.bg, "#000000", 0.08)
    : mixHex(theme.ink, "#000000", 0.08);
  const darkInk = relativeLuminance(theme.bg) >= relativeLuminance(theme.ink)
    ? theme.bg
    : theme.ink;
  return {
    bg: darkBg,
    surface: mixHex(darkBg, darkInk, 0.09),
    ink: darkInk,
    muted: mixHex(darkInk, darkBg, 0.25),
    gold: mixHex(theme.gold, "#FFFFFF", 0.12),
    goldDeep: theme.goldDeep,
    burgundy: mixHex(theme.burgundy, "#FFFFFF", 0.3),
  };
}
