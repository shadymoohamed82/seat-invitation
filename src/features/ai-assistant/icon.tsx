/**
 * Assistant icon — the little teddy's face (Shady 2026-12-16:
 * AI support "بهوية الدب" — in the teddy's identity; he has NO
 * name, never give him one). The robot mark is retired: a
 * confused entrant meets the same friendly face as the landing
 * welcome, not a machine. One 56 px disc, gold hairline,
 * `currentColor` glyph only; open state inverts the disc.
 * States unchanged: resting / suggestion dot / open / loading
 * arc / error dashed ring / offline dimmed. Never red, never
 * a number on the disc. This is the HOST assistant only — the
 * door and guest surfaces never render it (registration-gated
 * in index.tsx), so door ops stay formal and clean.
 *
 * First-visit hint: a stranger who does not know what the disc
 * does sees one quiet label beside it ("Lost? Ask me") until
 * they open it once — then it never shows again on this device
 * (localStorage, no account, no tracking). Ease over mystery:
 * nobody inside should feel lost.
 *
 * Position: fixed, inline-end side (bottom-right EN, bottom-left
 * AR), safe-area aware, above a fixed bottom bar when present;
 * hides while the phone keyboard is open.
 */
"use client";

import { useEffect, useState, type RefObject } from "react";
import type { AiIconState } from "@/lib/ai-panel-types";

export type { AiIconState } from "@/lib/ai-panel-types";

const HINT_SEEN_KEY = "ai-teddy-hint-seen";

/** The teddy's face: round ears, round head, muzzle, bow tie —
 * the same identity as SeatMascot, drawn as a line glyph. */
export function TeddyMark() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* ears */}
      <circle cx="5.6" cy="5.4" r="2.5" />
      <circle cx="18.4" cy="5.4" r="2.5" />
      {/* head */}
      <circle cx="12" cy="11.4" r="6.6" />
      {/* eyes */}
      <circle cx="9.6" cy="10.2" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="10.2" r="1.05" fill="currentColor" stroke="none" />
      {/* muzzle + nose */}
      <ellipse cx="12" cy="14.1" rx="2.5" ry="1.8" />
      <circle cx="12" cy="13.5" r="0.75" fill="currentColor" stroke="none" />
      {/* bow tie */}
      <path d="M12 19.6 L8.9 18.2 L8.9 21 Z" fill="currentColor" stroke="none" />
      <path d="M12 19.6 L15.1 18.2 L15.1 21 Z" fill="currentColor" stroke="none" />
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
  hint,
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
  /** First-visit words beside the disc; null hides the hint. */
  hint: string | null;
  hasBottomBar: boolean;
  iconRef: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}) {
  const [hintSeen, setHintSeen] = useState(true);
  useEffect(() => {
    try {
      setHintSeen(window.localStorage.getItem(HINT_SEEN_KEY) === "1");
    } catch {
      setHintSeen(true);
    }
  }, []);
  if (hidden) return null;
  const showHint = Boolean(hint) && !hintSeen && state !== "open" && !offline;
  const open = () => {
    if (!hintSeen) {
      setHintSeen(true);
      try {
        window.localStorage.setItem(HINT_SEEN_KEY, "1");
      } catch {
        /* private mode — the hint simply returns next visit */
      }
    }
    onClick();
  };
  return (
    <>
      {showHint && (
        <span
          className="ai-icon-hint"
          data-bottom-bar={hasBottomBar ? "true" : undefined}
          aria-hidden="true"
        >
          {hint}
        </span>
      )}
      <button
        ref={iconRef}
        type="button"
        className="ai-icon"
        data-state={state}
        data-offline={offline ? "true" : undefined}
        data-bottom-bar={hasBottomBar ? "true" : undefined}
        aria-label={label}
        title={tooltip ?? undefined}
        onClick={open}
      >
        <TeddyMark />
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
    </>
  );
}
