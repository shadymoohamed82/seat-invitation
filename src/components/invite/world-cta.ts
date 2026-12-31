import type { CSSProperties } from "react";
import type { VenueTheme } from "@/lib/types";

/**
 * Rebuild38 lane D — the guest's primary action wears the
 * INVITATION's world, never the platform identity. Template
 * worlds are independent (Shady 2026-12-30): a linen-letter
 * wedding, a violet graduation and a sunset birthday must not
 * all reply through the same platform-lime pill. The fill is
 * the theme's own deep accent; the ink is whichever of the
 * world's ground/surface/ink reads best on it, and the fill
 * itself is walked toward black/white until the pair clears
 * WCAG AA 4.5:1 — contrast is a property of the pair, proven
 * per theme in tests/rebuild38-lane-d-world-cta.test.ts.
 */
/** Host-typed colours arrive messy — and stored theme JSON can be
 * partial or hostile at runtime despite the VenueTheme type.
 * Anything that is not a string is simply not a colour: trim,
 * expand #rgb, drop alpha, never throw on undefined/null/objects. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^#?([0-9a-f]{3,8})$/i.exec(value.trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join("");
  else if (h.length === 8) h = h.slice(0, 6);
  else if (h.length !== 6) return null;
  return `#${h}`;
}
function rgb(hex: unknown): [number, number, number] | null {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const n = parseInt(norm.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}
function luminance(hex: unknown): number {
  const c = rgb(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: unknown, b: unknown): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function mix(hex: unknown, toward: unknown, t: number): string {
  const a = rgb(hex); const b = rgb(toward);
  if (!a || !b) return normalizeHex(hex) ?? "#101418";
  return toHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as [number, number, number]);
}

/** The world's primary pair: deep-accent fill, AA ink on it. */
export function worldCtaPair(
  theme: Partial<VenueTheme> | null | undefined,
): { background: string; color: string } {
  const inks = [theme?.bg, theme?.surface, theme?.ink, "#ffffff", "#101418"]
    .map(normalizeHex).filter((v): v is string => v !== null);
  let background = normalizeHex(theme?.goldDeep) ?? normalizeHex(theme?.gold) ?? "#101418";
  let color = inks[0] ?? "#ffffff";
  for (let step = 0; step <= 20; step++) {
    color = inks.reduce((best, ink) =>
      contrastRatio(background, ink) > contrastRatio(background, best) ? ink : best, inks[0]);
    if (contrastRatio(background, color) >= 4.5) break;
    // Walk the fill away from the ink's luminance until AA.
    background = mix(background, luminance(color) > 0.35 ? "#000000" : "#ffffff", 0.12);
  }
  return { background, color };
}

export function worldCtaStyle(theme: Partial<VenueTheme> | null | undefined): CSSProperties {
  const { background, color } = worldCtaPair(theme);
  return {
    background,
    color,
    border: `1px solid ${mix(background, color, 0.25)}`,
    boxShadow: `0 10px 28px -12px ${background}`,
  };
}
