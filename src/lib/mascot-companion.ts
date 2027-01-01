/**
 * Mascot companion — pure position + route logic (rebuild slice A).
 *
 * Shady 2026-12-17: the little teddy (he has NO name, never give
 * him one) is the assistant always with you — he moves on screen
 * and the user changes his place by hand, dragging him. This
 * module is the testable brain of that: where he may sit, how a
 * tap differs from a drag, how the keyboard moves him, where the
 * panel opens beside him, and on which surfaces he appears at
 * all. No DOM, no React — the icon leaf owns the pointer events
 * and calls these helpers, so every rule is pinned by unit tests
 * (tests/rebuild-mascot.test.ts).
 *
 * Lives in src/lib, not the feature, per the ai-panel-types
 * precedent: feature leaves must not import each other, and the
 * shell (index.tsx) + icon leaf both need these rules.
 *
 * Position is stored per device as viewport FRACTIONS of the
 * disc's top-left corner, so rotation / resize / a different
 * window keeps him in the same relative place, then clamping
 * pulls him back inside with a safe margin. Nothing is sent
 * anywhere; localStorage only, like the first-visit hint.
 */

/** Disc diameter — mirrors --ai-icon-size in globals.css. */
export const MASCOT_SIZE = 56;
/** Safe margin kept between the disc and every viewport edge. */
export const MASCOT_MARGIN = 12;
/** Pointer travel (px) below which a press is still a tap. */
export const MASCOT_DRAG_THRESHOLD = 6;
/** Arrow-key step (px); Shift multiplies it. */
export const MASCOT_KEY_STEP = 16;
export const MASCOT_KEY_STEP_BIG = 48;
/** localStorage key for the per-device fraction position. */
export const MASCOT_POSITION_KEY = "ai-teddy-position";
/** Gap between disc and panel / hint label. */
export const MASCOT_GAP = 12;

export interface MascotFraction {
  /** Top-left x as a fraction of viewport width, 0..1. */
  fx: number;
  /** Top-left y as a fraction of viewport height, 0..1. */
  fy: number;
}

export interface MascotPx {
  left: number;
  top: number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** Clamp a pixel position so the whole disc stays in the viewport. */
export function clampMascotPx(
  pos: MascotPx,
  viewportW: number,
  viewportH: number,
): MascotPx {
  return {
    left: clamp(pos.left, MASCOT_MARGIN, viewportW - MASCOT_SIZE - MASCOT_MARGIN),
    top: clamp(pos.top, MASCOT_MARGIN, viewportH - MASCOT_SIZE - MASCOT_MARGIN),
  };
}

/** Fraction → clamped pixels for the current viewport. */
export function mascotPxFromFraction(
  fraction: MascotFraction,
  viewportW: number,
  viewportH: number,
): MascotPx {
  return clampMascotPx(
    { left: fraction.fx * viewportW, top: fraction.fy * viewportH },
    viewportW,
    viewportH,
  );
}

/** Pixels → fraction (clamped first, so storage is always valid). */
export function mascotFractionFromPx(
  pos: MascotPx,
  viewportW: number,
  viewportH: number,
): MascotFraction {
  const clamped = clampMascotPx(pos, viewportW, viewportH);
  return {
    fx: viewportW > 0 ? clamped.left / viewportW : 0,
    fy: viewportH > 0 ? clamped.top / viewportH : 0,
  };
}

/** True once pointer travel means "dragging", not "tapping". */
export function isMascotDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > MASCOT_DRAG_THRESHOLD;
}

/** Arrow-key movement in px, or null for any other key. */
export function mascotKeyboardDelta(
  key: string,
  shiftKey: boolean,
): { dx: number; dy: number } | null {
  const step = shiftKey ? MASCOT_KEY_STEP_BIG : MASCOT_KEY_STEP;
  switch (key) {
    case "ArrowLeft":
      return { dx: -step, dy: 0 };
    case "ArrowRight":
      return { dx: step, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -step };
    case "ArrowDown":
      return { dx: 0, dy: step };
    default:
      return null;
  }
}

/** Serialize a fraction for localStorage (4dp is plenty). */
export function serializeMascotPosition(fraction: MascotFraction): string {
  return JSON.stringify({
    fx: Number(fraction.fx.toFixed(4)),
    fy: Number(fraction.fy.toFixed(4)),
  });
}

/** Parse a stored position; anything malformed means "default corner". */
export function parseMascotPosition(raw: string | null): MascotFraction | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { fx, fy } = parsed as Record<string, unknown>;
    if (typeof fx !== "number" || typeof fy !== "number") return null;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return null;
    return { fx: clamp(fx, 0, 1), fy: clamp(fy, 0, 1) };
  } catch {
    return null;
  }
}

/**
 * Where the ≥768px panel card opens: beside the disc, preferring
 * above him (his resting corner is the bottom), flipping below
 * when there is no room above, always clamped inside the
 * viewport with the safe margin. Phone keeps the bottom sheet —
 * this helper is never consulted there.
 */
export function mascotPanelAnchor(
  disc: MascotPx,
  panelW: number,
  panelH: number,
  viewportW: number,
  viewportH: number,
): MascotPx {
  const above = disc.top - MASCOT_GAP - panelH;
  const below = disc.top + MASCOT_SIZE + MASCOT_GAP;
  const top = above >= MASCOT_MARGIN ? above : below;
  return {
    left: clamp(
      disc.left + MASCOT_SIZE - panelW,
      MASCOT_MARGIN,
      viewportW - panelW - MASCOT_MARGIN,
    ),
    top: clamp(top, MASCOT_MARGIN, viewportH - panelH - MASCOT_MARGIN),
  };
}

/**
 * Which side the first-visit hint label sits on: toward the
 * screen centre, so it never runs off the edge he was dragged to.
 * "before" = label left of the disc, "after" = label right of it.
 */
export function mascotHintSide(discLeft: number, viewportW: number): "before" | "after" {
  return discLeft + MASCOT_SIZE / 2 <= viewportW / 2 ? "after" : "before";
}

/**
 * Surfaces where the companion disc is always present (Shady:
 * "always with you"): the platform's own pages and the
 * organizer's pages. Everywhere else he is absent — above all
 * the guest invitation (/invite), the door (/door) and check-in
 * (/checkin) stay formal and clean, and the operator console is
 * not a companion surface either. The FULL panel is a separate,
 * stricter gate (registration + server context in the shell);
 * on companion-only surfaces a tap goes to /prepared instead.
 */
const COMPANION_PREFIXES = [
  "/studio",
  "/templates",
  "/solutions",
  "/halls",
  "/help",
  "/privacy",
  "/pricing",
  "/agent",
  "/prepared",
  "/automation",
  "/settings",
  "/home",
  "/events",
  "/team",
] as const;

/**
 * Public-face paths that carry a canonical /ar or /en prefix
 * (middleware rewrites them internally, but usePathname still
 * sees the prefixed URL). Only these may shed the prefix here —
 * a prefixed guest/door/app URL is not a real route and must
 * stay hidden, never inherit companion presence by stripping.
 */
const LOCALIZED_COMPANION_PREFIXES = [
  "/templates",
  "/solutions",
  "/help",
  "/privacy",
  "/pricing",
] as const;

export type MascotSurface = "companion" | "hidden";

export function mascotSurface(pathname: string | null | undefined): MascotSurface {
  if (!pathname) return "hidden";
  if (pathname === "/") return "companion";
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const localized = /^\/(?:en|ar)(\/.*)?$/.exec(trimmed);
  if (localized) {
    const rest = localized[1] ?? "/";
    if (rest === "/") return "companion";
    // Lane C: the sample is the guest's own view of the invitation
    // — formal, like /invite and guest-view; the teddy covered the
    // couple's names at 390px.
    if (/^\/templates\/sample\/[^/]+$/.test(rest)) return "hidden";
    return LOCALIZED_COMPANION_PREFIXES.some(
      (prefix) => rest === prefix || rest.startsWith(`${prefix}/`),
    )
      ? "companion"
      : "hidden";
  }
  const clean = trimmed;
  // Shape S7: the guest-view sample lives under /events but IS a
  // formal guest surface — the companion never appears on it.
  if (/^\/events\/[^/]+\/guest-view$/.test(clean)) return "hidden";
  if (/^\/templates\/sample\/[^/]+$/.test(clean)) return "hidden";
  return COMPANION_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`),
  )
    ? "companion"
    : "hidden";
}
