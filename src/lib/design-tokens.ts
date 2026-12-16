/**
 * Design-token contract — the single source of truth for colour.
 *
 * Premium round, guide takeaway 2 (Radix Colors + DTCG + Style
 * Dictionary discipline, studied — not copied — from
 * /home/hatch/tmp-verify/open-source-guide/GUIDE.md §3):
 *
 * - THREE TIERS. Primitives (the 12-step scales below) → semantic
 *   PAIRS (the middle tier, `SEMANTIC_PAIRS`) → components. A
 *   component never picks a raw hex; it picks a pair whose contrast
 *   is already verified. That is the whole contract: "gold" is not
 *   a colour in this file, it is a set of pairs that are safe to
 *   put text on.
 * - 12 STEPS WITH JOBS (Radix shape). 1–2 background, 3–5 surface
 *   + hover, 6–8 border, 9–10 solid fills, 11–12 text. A step is
 *   only ever used for its job. Gold is the accent: it frames and
 *   highlights, it never fills a page (60-30-10, see globals.css).
 * - LIGHT/DARK ARE SEPARATE SCALES. Dark is a re-drawn scale, not
 *   light inverted (the frontend-design skill's rule, via
 *   toDarkTheme). `html.dark` in globals.css swaps the same
 *   `--gold-*` / `--neutral-*` / `--burgundy-*` variables to the
 *   dark scale — components keep the same variable names.
 * - THE ORGANIZER ACCENT PLUGS IN AS THE SAME SHAPE (D5). One
 *   brand colour takes gold's place in the same jobs; it must pass
 *   the same 4.5:1 gate on black (`accentPairPasses`, which wraps
 *   the existing `accentPassesContrast` gate in
 *   organizer-identity.ts — the gate itself is NOT re-implemented
 *   here). An accent that fails the gate is refused at save time;
 *   it never reaches a screen.
 * - CONTRAST IS A PROPERTY OF THE PAIR, NOT THE COLOUR. Every pair
 *   in `SEMANTIC_PAIRS` carries its own minimum ratio and is walked
 *   by tests/design-token-contrast.test.ts, which FAILS CI if any
 *   pair drops under its bar (4.5:1 normal text, 3:1 large text /
 *   UI). Radix guarantees its text steps with APCA, not WCAG — so
 *   every pair here is re-verified against WCAG 2.2 AA.
 *
 * WHAT THIS FILE DOES NOT DO (deliberate, named — not an oversight):
 * - It does not re-skin anything. The values below ARE the shipped
 *   values (#C9A227, #2A1D13, #FAF6EF, #6D1A2D, …) arranged into
 *   scales; no new palette, no new font, no visual change.
 * - It does not bless hairline borders as contrast pairs. The gold
 *   hairline borders (#C9A227 at 27–53% alpha on cream, ~1.2–2.3:1)
 *   are decorative, not text: WCAG 1.4.11 exempts decorative
 *   boundaries, and the product's look is the hairline. Borders
 *   live in steps 6–8 and are never asserted as text pairs.
 * - Chrome migration (R2-1) adopts the CHROME_* roles below on
 *   owned chrome surfaces; unmigrated gold-as-text sites remain
 *   pinned in KNOWN_CONTRAST_GAPS until their own slices.
 *
 * HOW A NEW SCREEN PASSES (the standard for future builds):
 * pick a semantic pair from SEMANTIC_PAIRS (or `accentPairs` for
 * the organizer accent), use the CSS variables it names, and add
 * the pair to the test if it is new. A screen that invents a hex,
 * or puts a step-9 solid colour behind light text, or uses gold as
 * body text on a light background, fails the contract — see the
 * "standard for future builds" paragraph in the premium-round
 * report for the one-paragraph version.
 *
 * CSS PARITY: the scale values here are mirrored as CSS variables
 * in src/app/globals.css (`:root` = light, `html.dark` = dark).
 * The contrast test parses globals.css and asserts every variable
 * equals the value here — the two can never drift silently.
 */

import {
  accentContrastOnBlack,
  accentPassesContrast,
} from "./shared/organizer-identity";
import { contrastRatio, relativeLuminance, type VenueTheme } from "./types";

/** A 12-step scale: step number → #RRGGBB. Jobs per Radix: 1–2
 * background, 3–5 surface + hover, 6–8 border, 9–10 solid fills,
 * 11–12 text. */
export type TwelveStepScale = {
  readonly 1: string;
  readonly 2: string;
  readonly 3: string;
  readonly 4: string;
  readonly 5: string;
  readonly 6: string;
  readonly 7: string;
  readonly 8: string;
  readonly 9: string;
  readonly 10: string;
  readonly 11: string;
  readonly 12: string;
};

export const scaleSteps = (s: TwelveStepScale): string[] => [
  s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11], s[12],
];

/* ------------------------------------------------------------------ */
/* GOLD / CHAMPAGNE — the accent scale. Light steps 1–7 are mixes of  */
/* #C9A227 toward the page paper #FAF6EF (luminance strictly falls   */
/* 1 → 12); dark steps are re-drawn for the night, not inverted:     */
/* step 9 is the toDarkTheme gold (#C9A227 + 12% white), step 10 the  */
/* shipped --brand-gold-light, steps 11–12 the text golds.           */
/*                                                                     */
/* Step 11 light (#8A6D1B) is the one fragile value in this file:     */
/* 4.55:1 on paper — it passes, by 0.05. It is the darkest gold that  */
/* still reads as gold; anything lighter fails. Do not "brighten" it. */
/* Step 12 light (#6E5613, 6.49:1) is the safe choice for small text. */
/* ------------------------------------------------------------------ */

export const GOLD_LIGHT: TwelveStepScale = {
  1: "#F7F0E1",
  2: "#F3EAD3",
  3: "#EEE2BF",
  4: "#E8D8A7",
  5: "#E2CE8F",
  6: "#DDC477",
  7: "#D5B759",
  8: "#C9A227",
  9: "#C9A227",
  10: "#B08D3C",
  11: "#8A6D1B",
  12: "#6E5613",
};

export const GOLD_DARK: TwelveStepScale = {
  1: "#171310",
  2: "#211A12",
  3: "#2B2216",
  4: "#372C1C",
  5: "#453723",
  6: "#57482C",
  7: "#6E5A35",
  8: "#8A703F",
  9: "#CFAF42",
  10: "#D9B84A",
  11: "#E7C873",
  12: "#F5E9C8",
};

/* ------------------------------------------------------------------ */
/* NEUTRAL / INK — the paper-and-ink scale. Two documented           */
/* exceptions to strict luminance order (Radix orders by job, and so */
/* do we):                                                             */
/* - Light step 3 (#FFFDF8, the card surface) is LIGHTER than step 1  */
/*   (#FAF6EF, the page): cards sit lighter than the page in this     */
/*   product. Steps 4–8 then fall monotonically.                      */
/* - Dark steps 9–10 (#3D2C1C / #4D3A24) are the dark-mode .btn-gold  */
/*   solids (button + hover), not a luminance step: they sit between  */
/*   steps 5 and 6 in lightness because a dark button is a dark       */
/*   solid, not a surface. Steps 1–8 rise monotonically; 11–12 are    */
/*   the text steps.                                                   */
/* - Light steps 9–10 are the same idea in reverse: 9 is the ink       */
/*   button solid (#2A1D13), 10 is its hover (#3D2C1C, LIGHTER —       */
/*   the shipped .btn-gold:hover). Steps 11–12 are the text steps      */
/*   (muted #6B543F, body #3B2A1E). Job order, not luminance order,     */
/*   for steps 9–12 in both themes — that is the documented shape.     */
/* ------------------------------------------------------------------ */

export const NEUTRAL_LIGHT: TwelveStepScale = {
  1: "#FAF6EF",
  2: "#F3EDE0",
  3: "#FFFDF8",
  4: "#F8F2E3",
  5: "#EFE6D2",
  6: "#D8CBB2",
  7: "#BFAE8F",
  8: "#8A7A5E",
  9: "#2A1D13",
  10: "#3D2C1C",
  11: "#6B543F",
  12: "#3B2A1E",
};

export const NEUTRAL_DARK: TwelveStepScale = {
  1: "#171310",
  2: "#1E1813",
  3: "#241D16",
  4: "#2E251B",
  5: "#3A2F22",
  6: "#4A3D2C",
  7: "#5E4E38",
  8: "#7A6748",
  9: "#3D2C1C",
  10: "#4D3A24",
  11: "#B9A888",
  12: "#F5EEDD",
};

/* ------------------------------------------------------------------ */
/* BURGUNDY — the booked-seat scale (the locked seat colours:        */
/* glowing gold = available, deep burgundy = booked, gold crown =    */
/* VIP). Light steps 9–10 are the shipped burgundies (#6D1A2D,       */
/* #521220); dark steps 9–10 are exactly what toDarkTheme derives    */
/* (#6D1A2D + 30% white, #8E2438 + 30% white), so the scale and the   */
/* derivation agree. Steps 11–12 are the text burgundies.            */
/* ------------------------------------------------------------------ */

export const BURGUNDY_LIGHT: TwelveStepScale = {
  1: "#FBF1F2",
  2: "#F6E3E6",
  3: "#EFD2D7",
  4: "#E3B7BF",
  5: "#D29AA5",
  6: "#B97A87",
  7: "#9E5563",
  8: "#7E2A3A",
  9: "#6D1A2D",
  10: "#521220",
  11: "#631624",
  12: "#521220",
};

export const BURGUNDY_DARK: TwelveStepScale = {
  1: "#1F1216",
  2: "#2A181D",
  3: "#371E24",
  4: "#45242C",
  5: "#542B35",
  6: "#6B3642",
  7: "#7E4350",
  8: "#8F525F",
  9: "#995F6C",
  10: "#B06674",
  11: "#D69AA6",
  12: "#EFC3CB",
};

/** Fixed brand anchors (theme-independent — the same in light and
 * dark). --brand-gold / --brand-ink / --brand-ivory / --brand-paper
 * in globals.css are aliases of these steps; the old test pin
 * (tests/design-tokens.test.ts) still holds. */
export const BRAND_ANCHORS = {
  gold: GOLD_LIGHT[9],
  goldLight: GOLD_DARK[10],
  goldDeep: GOLD_LIGHT[10],
  ink: NEUTRAL_LIGHT[9],
  ivory: NEUTRAL_DARK[12],
  paper: NEUTRAL_LIGHT[1],
  night: NEUTRAL_DARK[1],
  nightSurface: NEUTRAL_DARK[3],
} as const;

/* ------------------------------------------------------------------ */
/* SEMANTIC PAIRS — the middle tier. A pair is a foreground on a      */
/* background, with its own minimum ratio. `kind` is "text" (4.5:1,   */
/* WCAG 2.2 AA normal text) or "large" (3:1, large text / UI). Every  */
/* ratio below was computed with the WCAG formula in lib/types.ts     */
/* (contrastRatio) and is re-checked by the contrast test on every    */
/* CI run. If a value in a scale changes, the pair built from it      */
/* fails here first — that is the point.                               */
/*                                                                     */
/* `css` names the CSS variables a component uses for the pair, so    */
/* the pair is usable without touching a hex: e.g. the gold-fill      */
/* button is `background: var(--gold-9); color: var(--ink-on-gold)`.  */
/* The variable is theme-relative: under `html.dark` it resolves to   */
/* the dark step of the same job (the test verifies BOTH resolutions  */
/* pass). One exception: `--gold-deep` is a fixed anchor (#B08D3C in  */
/* both themes), because goldDeep-as-text is only valid on the night. */
/* ------------------------------------------------------------------ */

export type PairKind = "text" | "large";

export interface SemanticPair {
  /** Stable id, e.g. "ink-on-gold". */
  id: string;
  fg: string;
  bg: string;
  /** Minimum WCAG ratio this pair must hold. */
  minRatio: number;
  kind: PairKind;
  /** Which theme the pair belongs to. */
  theme: "light" | "dark";
  /** Where the pair is used — the job, not the component. */
  usage: string;
  /** CSS variables that realise the pair (fg var, bg var). */
  css: readonly [string, string];
}

export const SEMANTIC_PAIRS: readonly SemanticPair[] = [
  // ——— light ———
  { id: "ink-on-paper", fg: "#2A1D13", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Admin card body text on paper (Step 8 card-admin)", css: ["--neutral-9", "--neutral-1"] },
  { id: "body-on-paper", fg: "#3B2A1E", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Body text on the page background", css: ["--neutral-12", "--neutral-1"] },
  { id: "body-on-surface", fg: "#3B2A1E", bg: "#FFFDF8", minRatio: 4.5, kind: "text", theme: "light", usage: "Body text on a card surface", css: ["--neutral-12", "--neutral-3"] },
  { id: "muted-on-surface", fg: "#6B543F", bg: "#FFFDF8", minRatio: 4.5, kind: "text", theme: "light", usage: "Muted / secondary text on a card surface", css: ["--neutral-11", "--neutral-3"] },
  { id: "muted-on-paper", fg: "#6B543F", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Muted text on the page background", css: ["--neutral-11", "--neutral-1"] },
  { id: "ivory-on-ink", fg: "#F5EEDD", bg: "#2A1D13", minRatio: 4.5, kind: "text", theme: "light", usage: ".btn-gold: ivory label on the deep-ink button", css: ["--brand-ivory", "--brand-ink"] },
  { id: "ink-on-gold", fg: "#2A1D13", bg: "#C9A227", minRatio: 4.5, kind: "text", theme: "light", usage: "Dark ink on a gold solid fill (gold buttons, chips, gold-fill pills)", css: ["--ink-on-gold", "--gold-9"] },
  { id: "ink-on-whatsapp-green", fg: "#2A1D13", bg: "#25D366", minRatio: 4.5, kind: "text", theme: "light", usage: "Dark ink on the WhatsApp green solid (invite button in LinksPanel) — the brand green stays, only the label darkens (Shady-approved, premium-round follow-up; measured 8.25:1)", css: ["--ink-on-whatsapp", "--whatsapp-green"] },
  { id: "gold-text-on-light", fg: "#8A6D1B", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Gold text on a light background — ONLY step 11, never the solid gold (2.25:1)", css: ["--gold-text", "--neutral-1"] },
  { id: "gold-text-strong-on-light", fg: "#6E5613", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Gold text on light, small sizes — the safe step-12 choice", css: ["--gold-12", "--neutral-1"] },
  { id: "eyebrow-on-paper", fg: "#6E5613", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Gold eyebrow label (11px) on the page paper — HostHeader (.eyebrow-gold); step 12 because step 11 fails ivory", css: ["--gold-eyebrow", "--neutral-1"] },
  { id: "eyebrow-on-ivory", fg: "#6E5613", bg: "#F5EEDD", minRatio: 4.5, kind: "text", theme: "light", usage: "Gold eyebrow label on ivory (the background step-11 gold fails at 4.24:1)", css: ["--gold-eyebrow", "--brand-ivory"] },
  { id: "burgundy-on-paper", fg: "#6D1A2D", bg: "#FAF6EF", minRatio: 4.5, kind: "text", theme: "light", usage: "Burgundy text (errors, booked labels) on paper", css: ["--burgundy-9", "--neutral-1"] },
  { id: "ivory-on-burgundy", fg: "#FFF8EC", bg: "#6D1A2D", minRatio: 4.5, kind: "text", theme: "light", usage: "Ivory label on a burgundy solid (booked chip, danger button)", css: ["--ivory-on-burgundy", "--burgundy-9"] },
  { id: "danger-on-tint", fg: "#B3261E", bg: "#FDF0F0", minRatio: 4.5, kind: "text", theme: "light", usage: "Danger text on the danger tint (armed delete, form errors)", css: ["--danger", "--danger-bg"] },
  { id: "danger-deep-on-tint", fg: "#8A1A2D", bg: "#FDF0F0", minRatio: 4.5, kind: "text", theme: "light", usage: "Deep danger text on the danger tint", css: ["--danger-deep", "--danger-bg"] },
  { id: "ticket-ink-on-white", fg: "#2A1D13", bg: "#FFFFFF", minRatio: 4.5, kind: "text", theme: "light", usage: "The entry ticket: dark ink on paper-white, in BOTH themes (never darkened)", css: ["--ticket-ink", "--ticket-bg"] },
  { id: "gold-on-ink", fg: "#C9A227", bg: "#2A1D13", minRatio: 4.5, kind: "text", theme: "light", usage: "Gold glyphs/labels on the deep-ink button or seal disc", css: ["--gold-9", "--brand-ink"] },
  // ——— dark ———
  { id: "ivory-on-night", fg: "#FAF6EF", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Live-card body text on the night surface (Step 8 card-live)", css: ["--brand-paper", "--neutral-1"] },
  { id: "ivory-on-dark-surface", fg: "#F5EEDD", bg: "#241D16", minRatio: 4.5, kind: "text", theme: "dark", usage: "Admin-card body text on the dark surface", css: ["--neutral-12", "--neutral-3"] },
  { id: "muted-dark-on-dark-surface", fg: "#B9A888", bg: "#241D16", minRatio: 4.5, kind: "text", theme: "dark", usage: "Muted text on the dark surface (venue muted, dark mode)", css: ["--neutral-11", "--neutral-3"] },
  { id: "gold-on-night", fg: "#C9A227", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Gold eyebrow / seal text on the night (hero, invitation)", css: ["--brand-gold", "--neutral-1"] },
  { id: "gold-light-on-night", fg: "#D9B84A", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Lightened gold text on the night (focus ring, dark-mode gold)", css: ["--gold-10", "--neutral-1"] },
  { id: "gold-text-on-dark", fg: "#E7C873", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Gold text on dark, small sizes — the dark step-11", css: ["--gold-11", "--neutral-1"] },
  { id: "eyebrow-on-night", fg: "#E7C873", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Gold eyebrow label (11px) on the night — HostHeader in dark mode (.eyebrow-gold)", css: ["--gold-eyebrow", "--neutral-1"] },
  { id: "eyebrow-on-dark-surface", fg: "#E7C873", bg: "#241D16", minRatio: 4.5, kind: "text", theme: "dark", usage: "Gold eyebrow label on the dark card surface", css: ["--gold-eyebrow", "--night-surface"] },
  { id: "amber-on-night", fg: "#FCD34D", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Amber status text inside a dark live card", css: ["--amber-on-night", "--neutral-1"] },
  { id: "danger-light-on-night", fg: "#FCA5A5", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Danger text on the night (dark-mode armed delete)", css: ["--danger", "--neutral-1"] },
  { id: "gold-deep-on-night", fg: "#B08D3C", bg: "#171310", minRatio: 4.5, kind: "text", theme: "dark", usage: "Gold-deep text on the night — the ONLY theme where goldDeep may be text", css: ["--gold-deep", "--neutral-1"] },
  { id: "gold-on-dark-surface", fg: "#CFAF42", bg: "#241D16", minRatio: 4.5, kind: "text", theme: "dark", usage: "Derived dark gold (toDarkTheme) on the dark card surface", css: ["--gold-9", "--neutral-3"] },
  { id: "ivory-on-dark-burgundy", fg: "#FFF8EC", bg: "#995F6C", minRatio: 4.5, kind: "text", theme: "dark", usage: "Ivory label on the dark-derived burgundy fill (Grand Hall dark)", css: ["--ivory-on-burgundy", "--burgundy-9"] },
];

/** Check one pair: the real WCAG 2.2 ratio and whether it holds. */
export function checkPair(pair: Pick<SemanticPair, "fg" | "bg" | "minRatio">): {
  ratio: number;
  pass: boolean;
} {
  const ratio = contrastRatio(pair.fg, pair.bg);
  return { ratio, pass: ratio >= pair.minRatio };
}

/** Check every contract pair. The contrast test asserts all pass. */
export function checkAllPairs(): (SemanticPair & { ratio: number; pass: boolean })[] {
  return SEMANTIC_PAIRS.map((p) => ({ ...p, ...checkPair(p) }));
}

/* ------------------------------------------------------------------ */
/* ORGANIZER BRAND ACCENT (D5) — one accent, same shape as gold.      */
/* The accent takes gold's place in the same jobs, so it must pass    */
/* the same three pairs the gold does: on black (the save-time gate,  */
/* already enforced by accentPassesContrast in organizer-identity.ts  */
/* — reused here, never re-implemented), as text on the night, and    */
/* with dark ink on it as a solid fill. A candidate that fails any    */
/* one of the three is not a usable accent.                            */
/* ------------------------------------------------------------------ */

export interface AccentPairCheck {
  accent: string;
  /** The D5 save-time gate: accent on black ≥ 4.5:1. */
  onBlack: number;
  /** Accent as text on the night surface. */
  onNight: number;
  /** Dark ink on the accent as a solid fill. */
  inkOnAccent: number;
  pass: boolean;
}

export function accentPairs(accent: string): AccentPairCheck {
  const onBlack = accentContrastOnBlack(accent);
  const onNight = contrastRatio(accent, NEUTRAL_DARK[1]);
  const inkOnAccent = contrastRatio(NEUTRAL_LIGHT[9], accent);
  return {
    accent,
    onBlack,
    onNight,
    inkOnAccent,
    pass:
      accentPassesContrast(accent) &&
      onNight >= 4.5 &&
      inkOnAccent >= 4.5,
  };
}

/** True when an organizer accent is usable in every gold job. */
export function accentPairPasses(accent: string): boolean {
  return accentPairs(accent).pass;
}

/* ------------------------------------------------------------------ */
/* VENUE THEMES — the pairs a venue theme must hold, in the theme as  */
/* given. The caller passes the light theme, or toDarkTheme(theme)    */
/* for the dark walk. Only pairs the product actually renders are     */
/* listed: ink on background, muted on surface, dark ink on the gold  */
/* solid, ivory on the burgundy solid. Gold-as-text on a LIGHT venue  */
/* background is deliberately NOT listed — it fails (2.25:1) and no   */
/* screen may do it; the contract pair for that job is                */
/* gold-text-on-light (step 11) instead.                              */
/* ------------------------------------------------------------------ */

export function venueThemePairs(theme: VenueTheme): {
  id: string;
  fg: string;
  bg: string;
  minRatio: number;
}[] {
  return [
    { id: "ink-on-bg", fg: theme.ink, bg: theme.bg, minRatio: 4.5 },
    { id: "muted-on-surface", fg: theme.muted, bg: theme.surface, minRatio: 4.5 },
    { id: "ink-on-gold", fg: NEUTRAL_LIGHT[9], bg: theme.gold, minRatio: 4.5 },
    { id: "ivory-on-burgundy", fg: "#FFF8EC", bg: theme.burgundy, minRatio: 4.5 },
  ];
}

/* ------------------------------------------------------------------ */
/* KNOWN CONTRAST GAPS — measured failures that are NOT in the pairs  */
/* above, because the pair does not exist yet. Each entry is pinned   */
/* by the contrast test (the test asserts the ratio is still what is  */
/* recorded here): fixing one means deleting its entry from this list */
/* AND adding the fixed pair to SEMANTIC_PAIRS. A gap is never        */
/* silently left — it is named, measured, and owned by the round      */
/* that fixes it.                                                      */
/* ------------------------------------------------------------------ */

export interface KnownContrastGap {
  id: string;
  fg: string;
  bg: string;
  /** Ratio measured with contrastRatio at authoring time. */
  measuredRatio: number;
  where: string;
  fix: string;
}

export const KNOWN_CONTRAST_GAPS: readonly KnownContrastGap[] = [
  {
    id: "ivory-on-dark-burgundy-metro",
    fg: "#FFF8EC",
    bg: "#B06674",
    measuredRatio: 3.98,
    where:
      "Dark mode, Metropolitan / Cabaret / any venue whose burgundy is #8E2438: toDarkTheme lightens it to #B06674, and the ivory label on that fill (SeatingRulesPanel booked chip, TemplatesSection danger button) reads 3.98:1 — under AA, over the 3:1 large-text bar. Grand Hall dark (#995F6C) passes at 4.73:1, so this is venue-dependent, not universal.",
    fix: "Darken the dark-derived burgundy for #8E2438 venues, or use dark ink on the dark burgundy fill — a design decision for the coordinator (toDarkTheme lives outside this round's files).",
  },
  {
    id: "gold-as-text-on-light",
    fg: "#C9A227",
    bg: "#FAF6EF",
    measuredRatio: 2.25,
    where:
      "Gold #C9A227 as TEXT on light (2.25:1). Figma-polish round migrated the product-chrome sites (door VIP/already-in, EventCard day numeral, monograms, door-setup steps, invite eyebrows, edition mark) to --gold-eyebrow / --chrome-accent-strong. Remaining: venue-theme gold used as text where the venue surface is light (SeatMap/Hall3D chips sit on ink tints and pass; any new theme.gold text on a light card reopens this).",
    fix: "Keep migrating: gold text on light = step 12 #6E5613 (6.49:1) via --gold-eyebrow; theme.gold stays fills/borders/night text only.",
  },
  {
    id: "gold-deep-as-text-on-light",
    fg: "#B08D3C",
    bg: "#FAF6EF",
    measuredRatio: 2.9,
    where:
      "theme.goldDeep used as TEXT on a light card (2.90:1). Audit sites: DoorSetupChecklist.tsx:81 (door-setup link), SeatingRulesPanel.tsx:810 (overlap warning), TemplatesSection.tsx:273 (saved note). GoldDeep as text is only valid on the night (5.91:1, pair gold-deep-on-night).",
    fix: "Same migration as gold-as-text-on-light: use the step-11/12 gold-text pair on light backgrounds; keep goldDeep-as-text for dark surfaces only.",
  },
  {
    id: "white-check-on-gold-fill",
    fg: "#FFFFFF",
    bg: "#C9A227",
    measuredRatio: 2.42,
    where:
      "White #fff on a gold solid fill (2.42:1). The DoorSetupChecklist done-step ✓ was migrated to ink-on-gold in the Figma-polish round; this entry stays as the measured warning for any future white glyph on gold.",
    fix: "Ink-on-gold (#2A1D13 on #C9A227, 6.76:1) for every glyph/label on a gold fill — never white.",
  },
];


/* ------------------------------------------------------------------ */
/* CHROME (Notes Round 2, R2-1) — product chrome is calm and         */
/* constant; the event/hall carries the colour. Host tools use ONE   */
/* warm-neutral system, re-drawn per mode (not inverted). Cinematic  */
/* black+gold stays on invitation/entry/twin. Gold solid (#C9A227)   */
/* is fills/borders only — never body text on light (2.30:1 on       */
/* chrome bg); text gold is accent/accent-strong. Line/line-strong   */
/* are decorative boundaries paired with a label, not text pairs.    */
/* ------------------------------------------------------------------ */
export interface ChromeTokens {
  bg: string; surface: string; raised: string; overlay: string;
  ink: string; ink2: string; ink3: string;
  line: string; lineStrong: string;
  accent: string; accentStrong: string; accentSolid: string;
  onAccent: string; focus: string;
  danger: string; dangerBg: string; onDanger: string;
  success: string; successBg: string;
  warning: string; warningBg: string;
}
export const CHROME_LIGHT: ChromeTokens = {
  // Figma-polish round: chrome joins the Arch-in-the-Night identity —
  // ivory paper (neutral-1) + ivory card (neutral-3), warm walnut ink,
  // never grey/white. ink3 is the warm taupe that still passes 4.5:1
  // on ivory (the old stone #78716C fell to 4.45:1 there).
  bg: "#FAF6EF", surface: "#FFFDF8", raised: "#FFFDF8", overlay: "#FFFDF8",
  ink: "#2A1D13", ink2: "#6B543F", ink3: "#7A6748",
  line: "#E7DCC8", lineStrong: "#D8CBB2",
  accent: "#8A6D1B", accentStrong: "#6E5613", accentSolid: "#C9A227",
  onAccent: "#2A1D13", focus: "#6E5613",
  danger: "#B3261E", dangerBg: "#FDF0F0", onDanger: "#FFF8EC",
  success: "#1F6B4A", successBg: "#EAF5EF",
  warning: "#92400E", warningBg: "#FFF7E6",
};
export const CHROME_DARK: ChromeTokens = {
  // Night side of the same identity: warm night ground + lifted walnut
  // surfaces (the neutral dark scale), ivory ink — not grey-black.
  bg: "#171310", surface: "#241D16", raised: "#2E251B", overlay: "#372C1C",
  ink: "#F5EEDD", ink2: "#C9BFA9", ink3: "#A89C86",
  line: "#372C1C", lineStrong: "#4A3D2C",
  accent: "#D9B84A", accentStrong: "#E7C873", accentSolid: "#C9A227",
  onAccent: "#2A1D13", focus: "#D9B84A",
  danger: "#FCA5A5", dangerBg: "#2A1715", onDanger: "#2A1D13",
  success: "#6EE7A8", successBg: "#14261C",
  warning: "#FCD34D", warningBg: "#2A2110",
};
/** CSS variable name per chrome role (globals.css parity). */
export const CHROME_CSS_VARS: Record<keyof ChromeTokens, string> = {
  bg: "--chrome-bg", surface: "--chrome-surface", raised: "--chrome-raised",
  overlay: "--chrome-overlay", ink: "--chrome-ink", ink2: "--chrome-ink-2",
  ink3: "--chrome-ink-3", line: "--chrome-line", lineStrong: "--chrome-line-strong",
  accent: "--chrome-accent", accentStrong: "--chrome-accent-strong",
  accentSolid: "--chrome-accent-solid", onAccent: "--chrome-on-accent",
  focus: "--chrome-focus", danger: "--chrome-danger", dangerBg: "--chrome-danger-bg",
  onDanger: "--chrome-on-danger", success: "--chrome-success",
  successBg: "--chrome-success-bg", warning: "--chrome-warning",
  warningBg: "--chrome-warning-bg",
};
function chromePairsFor(theme: "light" | "dark", t: ChromeTokens): SemanticPair[] {
  const surfaces = [["bg", t.bg], ["surface", t.surface], ["raised", t.raised], ["overlay", t.overlay]] as const;
  const texts = [["ink", t.ink], ["ink-2", t.ink2], ["ink-3", t.ink3],
    ["accent", t.accent], ["accent-strong", t.accentStrong],
    ["danger", t.danger], ["success", t.success], ["warning", t.warning]] as const;
  const pairs: SemanticPair[] = [];
  for (const [tn, fg] of texts) for (const [sn, bg] of surfaces) {
    pairs.push({ id: `chrome-${tn}-on-${sn}-${theme}`, fg, bg, minRatio: 4.5, kind: "text", theme,
      usage: `Chrome ${tn} text on ${sn} (${theme})`,
      css: [CHROME_CSS_VARS[tn === "ink-2" ? "ink2" : tn === "ink-3" ? "ink3" : tn === "accent-strong" ? "accentStrong" : tn as keyof ChromeTokens],
            CHROME_CSS_VARS[sn]] });
  }
  pairs.push(
    { id: `chrome-on-accent-${theme}`, fg: t.onAccent, bg: t.accentSolid, minRatio: 4.5, kind: "text", theme, usage: "Ink label on gold solid fill (fill only, never gold text on light)", css: ["--chrome-on-accent", "--chrome-accent-solid"] },
    { id: `chrome-danger-on-danger-bg-${theme}`, fg: t.danger, bg: t.dangerBg, minRatio: 4.5, kind: "text", theme, usage: "Danger text on danger tint", css: ["--chrome-danger", "--chrome-danger-bg"] },
    { id: `chrome-on-danger-${theme}`, fg: t.onDanger, bg: t.danger, minRatio: 4.5, kind: "text", theme, usage: "Label/glyph on danger solid", css: ["--chrome-on-danger", "--chrome-danger"] },
    { id: `chrome-success-on-success-bg-${theme}`, fg: t.success, bg: t.successBg, minRatio: 4.5, kind: "text", theme, usage: "Success text on success tint", css: ["--chrome-success", "--chrome-success-bg"] },
    { id: `chrome-warning-on-warning-bg-${theme}`, fg: t.warning, bg: t.warningBg, minRatio: 4.5, kind: "text", theme, usage: "Warning text on warning tint", css: ["--chrome-warning", "--chrome-warning-bg"] },
    { id: `chrome-focus-on-bg-${theme}`, fg: t.focus, bg: t.bg, minRatio: 3, kind: "large", theme, usage: "Focus ring on chrome bg (UI, 3:1)", css: ["--chrome-focus", "--chrome-bg"] },
    { id: `chrome-focus-on-surface-${theme}`, fg: t.focus, bg: t.surface, minRatio: 3, kind: "large", theme, usage: "Focus ring on chrome surface (UI, 3:1)", css: ["--chrome-focus", "--chrome-surface"] },
  );
  return pairs;
}
export const CHROME_PAIRS: readonly SemanticPair[] = [
  ...chromePairsFor("light", CHROME_LIGHT),
  ...chromePairsFor("dark", CHROME_DARK),
];

/* ------------------------------------------------------------------ */
/* CSS PARITY — the variable names globals.css must carry.            */
/* :root holds the light scale; html.dark re-defines the same names   */
/* to the dark scale. scaleToCssVars builds the expected map so the   */
/* test can compare it against the parsed stylesheet.                  */
/* ------------------------------------------------------------------ */

export function scaleToCssVars(
  prefix: "--gold" | "--neutral" | "--burgundy",
  scale: TwelveStepScale,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const) {
    out[`${prefix}-${n}`] = scale[n];
  }
  return out;
}

/** Every scale value must be a #RRGGBB hex (no alpha, no rgb()). */
export function isHex6(v: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(v);
}

/** Luminance order check for the test: strictly non-increasing for
 * light scales (1 lightest → 12 darkest), strictly non-decreasing
 * for dark scales. */
export function scaleLuminances(scale: TwelveStepScale): number[] {
  return scaleSteps(scale).map((h) => relativeLuminance(h));
}
