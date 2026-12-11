/**
 * Assistant icon — the robot mark (GLYPH.md, paste-in SVG).
 *
 * One 56 px black disc, gold hairline, `currentColor` glyph only.
 * Open state = the same SVG with the disc's colours inverted (gold
 * fill, black mark). States: resting / suggestion (one 6 px solid
 * gold dot, upper edge, no glow — D-SH9) / open / loading (2 px
 * gold arc sweep ~1.5 s/rev, backstop only; static under
 * reduced-motion) / error (muted gold dashed ring) / offline (whole
 * button 60% opacity, no dot). Never red, never a number on the disc.
 *
 * Position: fixed, inline-end side (bottom-right EN, bottom-left
 * AR), 16 px phone / 20 px tablet / 24 px desktop from the edge.
 * The bottom offset respects the safe area on phones
 * (`max(20px, env(safe-area-inset-bottom) + 12px)`, UX-NOTES §8.1)
 * and sits 16 px above a fixed bottom bar when the page has one.
 * The icon never moves, shrinks, or hides on scroll; it hides
 * while the phone keyboard is open (the provider detects it via
 * `visualViewport` resize + input focus).
 */
"use client";

import type { RefObject } from "react";
import type { AiIconState } from "@/lib/ai-panel-types";

export type { AiIconState } from "@/lib/ai-panel-types";

export function RobotMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="translate(0 1)">
        {/* antenna */}
        <line x1="12" y1="8.6" x2="12" y2="5.6" />
        <circle cx="12" cy="4.3" r="1.3" fill="currentColor" stroke="none" />
        {/* head */}
        <rect x="5.2" y="8.6" width="13.6" height="10.4" rx="3.2" />
        {/* ears */}
        <line x1="5.2" y1="12.6" x2="3.4" y2="12.6" />
        <line x1="18.8" y1="12.6" x2="20.6" y2="12.6" />
        {/* eyes (solid dots — no expression) */}
        <circle cx="9.2" cy="13.6" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="14.8" cy="13.6" r="1.5" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export function AiAssistantIcon({
  state,
  hasSuggestion,
  offline,
  hidden,
  tooltip,
  label,
  hasBottomBar,
  iconRef,
  onClick,
}: {
  state: AiIconState;
  hasSuggestion: boolean;
  offline: boolean;
  hidden: boolean;
  tooltip: string | null;
  label: string;
  hasBottomBar: boolean;
  iconRef: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}) {
  if (hidden) return null;
  return (
    <button
      ref={iconRef}
      type="button"
      className="ai-icon"
      data-state={state}
      data-offline={offline ? "true" : undefined}
      data-bottom-bar={hasBottomBar ? "true" : undefined}
      aria-label={label}
      title={tooltip ?? undefined}
      onClick={onClick}
    >
      <RobotMark />
      {state === "loading" && (
        <span className="ai-icon-arc" aria-hidden="true">
          <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
            <circle
              cx="28"
              cy="28"
              r="26"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="40 123"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}
      {hasSuggestion && state !== "open" && !offline && (
        <span className="ai-icon-dot" aria-hidden="true" />
      )}
      <span className="sr-only">{label}</span>
    </button>
  );
}
