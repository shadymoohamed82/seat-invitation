/**
 * Assistant icon — the little teddy's face (Shady 2026-12-16:
 * AI support "بهوية الدب" — in the teddy's identity; he has NO
 * name, never give him one). The robot mark is retired: a
 * confused entrant meets the same friendly face as the landing
 * welcome, not a machine. One 56 px disc, gold hairline,
 * `currentColor` glyph only; open state inverts the disc.
 * States unchanged: resting / suggestion dot / open / loading
 * arc / error dashed ring / offline dimmed. Never red, never
 * a number on the disc.
 *
 * Always with you (Shady 2026-12-17, rebuild slice A): the disc
 * is present on every platform/organizer surface (route rule in
 * `@/lib/mascot-companion`, applied by the shell) and the user
 * moves him by hand — drag with touch or mouse, arrow keys when
 * focused (Shift = bigger step). A press that travels ≤6 px is
 * still a tap and opens as before; a real drag never opens.
 * His place persists per device as viewport fractions
 * (localStorage, no account, no tracking) and is clamped inside
 * the viewport on resize/rotation. Until first dragged he rests
 * in the CSS corner (inline-end, safe-area aware, above a fixed
 * bottom bar when present) exactly as before. `touch-action:
 * none` lives on the disc only — the page never loses scrolling.
 * A gentle idle bob (transform-only, on the glyph, not the disc)
 * says "I'm here"; prefers-reduced-motion stills it, and he
 * holds still while dragged or while the panel is open.
 *
 * The ≥768 px panel opens beside him: this leaf publishes
 * --ai-panel-left/--ai-panel-top on <html> from his position
 * (globals.css consumes them; phone keeps the bottom sheet).
 * The first-visit hint label follows him and flips side near an
 * edge; once opened, it never shows again on this device.
 */
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import type { AiIconState } from "@/lib/ai-panel-types";
import {
  clampMascotPx,
  isMascotDrag,
  mascotFractionFromPx,
  mascotHintSide,
  mascotKeyboardDelta,
  mascotPanelAnchor,
  mascotPxFromFraction,
  parseMascotPosition,
  serializeMascotPosition,
  MASCOT_GAP,
  MASCOT_POSITION_KEY,
  MASCOT_SIZE,
  type MascotFraction,
  type MascotPx,
} from "@/lib/mascot-companion";

import identity from "@/components/identity33/identity.module.css";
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

/**
 * Publish where the ≥768 px panel card opens: beside him,
 * clamped (globals.css reads the vars; phone sheet ignores).
 */
function usePanelAnchor(
  iconRef: RefObject<HTMLButtonElement | null>,
  pos: MascotPx | null,
) {
  useEffect(() => {
    const publish = () => {
      const rect = iconRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vw = window.innerWidth;
      const panelW = vw >= 1024 ? 380 : 360;
      const panelH = vw >= 1024 ? 640 : 600;
      const anchor = mascotPanelAnchor(
        { left: rect.left, top: rect.top },
        panelW,
        Math.min(panelH, window.innerHeight),
        vw,
        window.innerHeight,
      );
      const root = document.documentElement.style;
      root.setProperty("--ai-panel-left", `${anchor.left}px`);
      root.setProperty("--ai-panel-top", `${anchor.top}px`);
    };
    publish();
    window.addEventListener("resize", publish);
    return () => {
      window.removeEventListener("resize", publish);
      document.documentElement.style.removeProperty("--ai-panel-left");
      document.documentElement.style.removeProperty("--ai-panel-top");
    };
  }, [iconRef, pos]);
}

/**
 * Drag + keyboard position for the disc. `pos` null means "never
 * moved on this device" — the CSS corner owns placement. Once
 * moved, pixels are explicit and the fraction is what persists.
 */
function useMascotPosition(iconRef: RefObject<HTMLButtonElement | null>) {
  const [pos, setPos] = useState<MascotPx | null>(null);
  const [dragging, setDragging] = useState(false);
  const fractionRef = useRef<MascotFraction | null>(null);
  const pressRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const suppressClickRef = useRef(false);

  const place = useCallback((next: MascotPx, persist: boolean) => {
    const clamped = clampMascotPx(next, window.innerWidth, window.innerHeight);
    setPos(clamped);
    fractionRef.current = mascotFractionFromPx(
      clamped,
      window.innerWidth,
      window.innerHeight,
    );
    if (persist) {
      try {
        window.localStorage.setItem(
          MASCOT_POSITION_KEY,
          serializeMascotPosition(fractionRef.current),
        );
      } catch {
        /* private mode — he simply returns to the corner next visit */
      }
    }
    return clamped;
  }, []);

  // Restore his place, then keep him inside on resize/rotation.
  useEffect(() => {
    let stored: MascotFraction | null = null;
    try {
      stored = parseMascotPosition(window.localStorage.getItem(MASCOT_POSITION_KEY));
    } catch {
      stored = null;
    }
    if (stored) {
      fractionRef.current = stored;
      setPos(mascotPxFromFraction(stored, window.innerWidth, window.innerHeight));
    }
    const onResize = () => {
      if (fractionRef.current) {
        setPos(
          mascotPxFromFraction(fractionRef.current, window.innerWidth, window.innerHeight),
        );
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  usePanelAnchor(iconRef, pos);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== undefined && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    pressRef.current = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const press = pressRef.current;
    if (!press) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (!dragging && !isMascotDrag(dx, dy)) return;
    setDragging(true);
    place({ left: press.left + dx, top: press.top + dy }, false);
  };

  const endPress = () => {
    if (dragging) {
      suppressClickRef.current = true;
      if (fractionRef.current) {
        try {
          window.localStorage.setItem(
            MASCOT_POSITION_KEY,
            serializeMascotPosition(fractionRef.current),
          );
        } catch {
          /* private mode — position simply does not persist */
        }
      }
    }
    pressRef.current = null;
    setDragging(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const delta = mascotKeyboardDelta(event.key, event.shiftKey);
    if (!delta) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    place({ left: rect.left + delta.dx, top: rect.top + delta.dy }, true);
  };

  /** True when the click ending a drag must not open the panel. */
  const consumeSuppressedClick = () => {
    const suppressed = suppressClickRef.current;
    suppressClickRef.current = false;
    return suppressed;
  };

  return {
    pos,
    dragging,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endPress,
      onPointerCancel: endPress,
      onKeyDown,
    },
    consumeSuppressedClick,
  };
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
  const { pos, dragging, handlers, consumeSuppressedClick } = useMascotPosition(iconRef);
  useEffect(() => {
    try {
      setHintSeen(window.localStorage.getItem(HINT_SEEN_KEY) === "1");
    } catch {
      setHintSeen(true);
    }
  }, []);
  if (hidden) return null;
  const showHint = Boolean(hint) && !hintSeen && state !== "open" && !offline && !dragging;
  const open = () => {
    if (consumeSuppressedClick()) return;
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
  const hintSide = pos ? mascotHintSide(pos.left, window.innerWidth) : null;
  return (
    <>
      {showHint && (
        <span
          className="ai-icon-hint"
          data-bottom-bar={!pos && hasBottomBar ? "true" : undefined}
          data-side={hintSide ?? undefined}
          style={
            pos
              ? {
                  top: pos.top + 14,
                  ...(hintSide === "after"
                    ? { left: pos.left + MASCOT_SIZE + MASCOT_GAP - 2 }
                    : { right: window.innerWidth - pos.left + MASCOT_GAP - 2 }),
                }
              : undefined
          }
          aria-hidden="true"
        >
          {hint}
        </span>
      )}
      <button
        ref={iconRef}
        type="button"
        className={`ai-icon ${identity.scope}`}
        data-state={state}
        data-offline={offline ? "true" : undefined}
        data-bottom-bar={!pos && hasBottomBar ? "true" : undefined}
        data-dragging={dragging ? "true" : undefined}
        data-moved={pos ? "true" : undefined}
        style={pos ? { left: pos.left, top: pos.top } : undefined}
        aria-label={label}
        title={tooltip ?? undefined}
        onClick={open}
        {...handlers}
      >
        <span className="ai-icon-bob" aria-hidden="true">
          <TeddyMark />
        </span>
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
