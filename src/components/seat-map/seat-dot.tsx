"use client";

/**
 * One seat dot + its colour rules (row 3 (h); moved verbatim from
 * SeatMap.tsx). Client component, so it stays in src/components —
 * never behind the seating server barrel (D-3B1-2/3). SeatMap
 * re-exports deepGold/seatDotColors/tableKeyActivates. The VIP
 * CrownIcon lives in @/components/icons (row 4 dedupe).
 */
import { memo } from "react";
import { contrastRatio, mixHex } from "@/lib/types";
import type { SeatView, VenueTheme } from "@/lib/types";

/**
 * v2.17.2 (P2, Wave 6) — a deeper gold for SMALL gold graphics on a
 * light hall: raw theme gold is 2.25:1 on the Grand Hall's cream, so
 * a gold dot or crown reads only by hue, not by contrast. Mixing
 * 30% toward the theme ink keeps it gold (70% gold) while clearing
 * WCAG 3:1 for non-text graphics on every venue, light and dark
 * (worst case 3.18:1, Garden Terrace — see
 * tests/seatmap-accessibility.test.ts). On dark halls the ink is
 * light, so the mix lightens instead — still gold, still ≥3:1.
 */
export function deepGold(theme: VenueTheme): string {
  // 55% ink: small text in deepGold must clear 4.5:1 on light
  // surfaces too (axe on create, Recovery2) — 30% read ~3.3-4.2.
  return mixHex(theme.gold, theme.ink, 0.55);
}

/** HELD-by-other base tone — one definition for the dot and the
 * legend swatch (Design46 dedupe). A JS constant, not a CSS
 * token: both consumers run mixHex() maths on it, which cannot
 * read a var(). The 3D scene keeps its own literal (lazy chunk;
 * importing this module there would grow it for one colour). */
export const HELD_TONE = "#A08A5A";

export interface SeatDotColors {
  fill: string;
  border: string;
  /** Resting opacity — 1 for every state. A HELD-by-other seat still
   * pulses (the .seat-dot-held animation), but its RESTING state
   * must read: the old 0.55 opacity put it at ~1.76:1. */
  opacity: number;
}

/**
 * v2.17.2 (P2, Wave 6) — the fill + border of one seat dot, chosen
 * so the state reads on the hall behind it (WCAG 1.4.11, ≥3:1 for
 * the boundary or the fill, light AND dark palettes, every venue):
 * - FREE keeps the locked gold fill; the BORDER carries the
 *   contrast (deep gold — the old #fff8 border was 1.04:1 on cream).
 * - BOOKED keeps the locked burgundy fill; on dark-bg venues the
 *   raw burgundy is 2.2:1, so the border is burgundy lightened
 *   toward the ink instead of the old #00000033.
 * - HELD by someone else was #A08A5A at 0.55 opacity (~1.76:1):
 *   it is now a deeper hold tone at full opacity (≥3.66:1).
 * - HELD by me keeps the gold fill; the border is deep gold, the
 *   gold ring (seat-dot-mine) is the extra cue, not the only one.
 */
export function seatDotColors(
  seat: SeatView,
  mine: boolean,
  theme: VenueTheme,
): SeatDotColors {
  if (seat.status === "BOOKED") {
    return {
      fill: theme.burgundy,
      border:
        contrastRatio(theme.burgundy, theme.bg) >= 3
          ? "#00000033"
          : mixHex(theme.burgundy, theme.ink, 0.5),
      opacity: 1,
    };
  }
  if (seat.status === "HELD") {
    if (mine) return { fill: theme.gold, border: deepGold(theme), opacity: 1 };
    const held = mixHex(HELD_TONE, theme.ink, 0.2);
    return { fill: held, border: held, opacity: 1 };
  }
  return { fill: theme.gold, border: deepGold(theme), opacity: 1 };
}

/**
 * v2.17.2 (P2, Wave 6) — the table keyboard rule, pure so the test
 * can prove it without a DOM: Enter/Space activate a table, every
 * other key does nothing, and a key pressed on a nested SEAT button
 * belongs to the seat — the seat is a real <button> and handles its
 * own keys, so the table must ignore it (target !== currentTarget).
 */
export function tableKeyActivates(
  key: string,
  target: EventTarget | null,
  currentTarget: EventTarget | null,
): boolean {
  if (target !== currentTarget) return false;
  return key === "Enter" || key === " ";
}

/** One seat dot — memoised so a map update only re-renders changed seats. */
export const SeatDot = memo(function SeatDot({
  seat,
  mine,
  selected,
  pending,
  shake,
  theme,
  size,
  tableLabel,
  destPulse,
  facingDeg = 0,
}: {
  seat: SeatView;
  mine: boolean;
  /** Host-selected (VIP assign, swap) — the same gold ring as "mine",
   * so "selected" always means the same thing (v1.3). */
  selected: boolean;
  /** L-05: the hold for this seat is in flight — optimistic gold glow. */
  pending?: boolean;
  /** L-05: this seat just lost the hold race — shake once. */
  shake?: boolean;
  theme: VenueTheme;
  size: number;
  tableLabel: string;
  /** B-PATH: the destination seat pulses once when the path lands. */
  destPulse?: boolean;
  /** Chair facing: degrees the chair front points (toward its table). */
  facingDeg?: number;
}) {
  // Efficiency37: a chair seen from above, not a dot — backrest arc
  // behind a cushion, rotated to face its table. State is colour AND
  // shape (gate §4/§6): FREE = open ring cushion, BOOKED = filled
  // cushion with a cross bar, HELD = dashed ring, mine/selected =
  // double ring. Colours stay the locked seatDotColors rule.
  const colors = seatDotColors(seat, mine, theme);
  const booked = seat.status === "BOOKED";
  const held = seat.status === "HELD" && !mine;
  return (
    <span
      data-chair
      className={[
        "seat-dot block",
        seat.status === "FREE" ? "seat-dot-available" : "",
        mine ? "seat-dot-mine rounded-full" : "",
        selected && !mine ? "seat-dot-selected rounded-full" : "",
        held ? "seat-dot-held" : "",
        destPulse ? "night-dest-pulse rounded-full" : "",
        pending ? "seat-dot-pending rounded-full" : "",
        shake ? "seat-dot-shake" : "",
      ].join(" ")}
      style={{ width: size, height: size, opacity: colors.opacity }}
      title={`${tableLabel} · ${seat.label}`}
    >
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        aria-hidden
        style={{ transform: `rotate(${facingDeg + 90}deg)`, display: "block" }}
      >
        {/* backrest — the arc behind the cushion (top = chair back) */}
        <path d="M4.5 9 A8.5 8.5 0 0 1 19.5 9" fill="none" stroke={colors.border} strokeWidth="3.2" strokeLinecap="round" />
        {/* cushion */}
        <circle
          cx="12" cy="14" r="6.4"
          fill={booked || mine || seat.status === "FREE" ? colors.fill : "none"}
          stroke={colors.border}
          strokeWidth="1.8"
          strokeDasharray={held ? "3 2.2" : undefined}
          className={booked ? "seat-shape-booked" : held ? "seat-shape-held" : "seat-shape-free"}
        />
        {booked && (
          <path d="M8.2 14 H15.8" stroke={theme.surface} strokeWidth="2.2" strokeLinecap="round" className="seat-shape-booked-bar" />
        )}
        {seat.status === "FREE" && !mine && (
          <circle cx="12" cy="14" r="2" fill={theme.surface} opacity="0.85" />
        )}
      </svg>
    </span>
  );
});

