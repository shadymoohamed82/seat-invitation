/**
 * Rebuild slice A — draggable always-present mascot assistant.
 *
 * Shady 2026-12-17: the little teddy (NO name, ever) is the
 * assistant always with you, moves on screen, and the user
 * changes his place by hand dragging him. These pins cover the
 * pure brain (@/lib/mascot-companion): drag math, clamping,
 * fraction persistence, tap-vs-drag threshold, keyboard steps,
 * panel anchoring, hint side, and the route allow/deny rule —
 * companion on platform/organizer surfaces, NEVER on the guest
 * invitation, door, or check-in. Source pins guard the wiring:
 * pointer capture + touch-action on the disc only, reduced
 * motion, panel vars, and the unchanged full-panel gate.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clampMascotPx,
  isMascotDrag,
  mascotFractionFromPx,
  mascotHintSide,
  mascotKeyboardDelta,
  mascotPanelAnchor,
  mascotPxFromFraction,
  mascotSurface,
  parseMascotPosition,
  serializeMascotPosition,
  MASCOT_DRAG_THRESHOLD,
  MASCOT_KEY_STEP,
  MASCOT_KEY_STEP_BIG,
  MASCOT_MARGIN,
  MASCOT_POSITION_KEY,
  MASCOT_SIZE,
} from "@/lib/mascot-companion";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("mascot drag math + clamping", () => {
  it("clamps the whole disc inside the viewport with the safe margin", () => {
    expect(clampMascotPx({ left: -100, top: -100 }, 390, 844)).toEqual({
      left: MASCOT_MARGIN,
      top: MASCOT_MARGIN,
    });
    expect(clampMascotPx({ left: 9999, top: 9999 }, 390, 844)).toEqual({
      left: 390 - MASCOT_SIZE - MASCOT_MARGIN,
      top: 844 - MASCOT_SIZE - MASCOT_MARGIN,
    });
    expect(clampMascotPx({ left: 100, top: 200 }, 390, 844)).toEqual({
      left: 100,
      top: 200,
    });
  });

  it("fraction round-trips and survives rotation via clamping", () => {
    const fraction = mascotFractionFromPx({ left: 195, top: 422 }, 390, 844);
    expect(fraction).toEqual({ fx: 0.5, fy: 0.5 });
    expect(mascotPxFromFraction(fraction, 390, 844)).toEqual({ left: 195, top: 422 });
    // Rotated phone: same relative place, still fully inside.
    const rotated = mascotPxFromFraction(fraction, 844, 390);
    expect(rotated.left).toBeLessThanOrEqual(844 - MASCOT_SIZE - MASCOT_MARGIN);
    expect(rotated.top).toBeLessThanOrEqual(390 - MASCOT_SIZE - MASCOT_MARGIN);
    // Extreme stored fraction clamps instead of leaving the screen.
    expect(mascotPxFromFraction({ fx: 1, fy: 1 }, 390, 844)).toEqual({
      left: 390 - MASCOT_SIZE - MASCOT_MARGIN,
      top: 844 - MASCOT_SIZE - MASCOT_MARGIN,
    });
  });

  it("tap vs drag: travel at or under the threshold still opens", () => {
    expect(isMascotDrag(0, 0)).toBe(false);
    expect(isMascotDrag(MASCOT_DRAG_THRESHOLD, 0)).toBe(false);
    expect(isMascotDrag(4, 4)).toBe(false);
    expect(isMascotDrag(MASCOT_DRAG_THRESHOLD + 1, 0)).toBe(true);
    expect(isMascotDrag(0, -40)).toBe(true);
  });

  it("keyboard: arrows step, Shift steps bigger, other keys ignored", () => {
    expect(mascotKeyboardDelta("ArrowLeft", false)).toEqual({ dx: -MASCOT_KEY_STEP, dy: 0 });
    expect(mascotKeyboardDelta("ArrowRight", true)).toEqual({ dx: MASCOT_KEY_STEP_BIG, dy: 0 });
    expect(mascotKeyboardDelta("ArrowUp", false)).toEqual({ dx: 0, dy: -MASCOT_KEY_STEP });
    expect(mascotKeyboardDelta("ArrowDown", true)).toEqual({ dx: 0, dy: MASCOT_KEY_STEP_BIG });
    expect(mascotKeyboardDelta("Enter", false)).toBeNull();
    expect(mascotKeyboardDelta(" ", false)).toBeNull();
    expect(MASCOT_KEY_STEP_BIG).toBeGreaterThan(MASCOT_KEY_STEP);
  });

  it("persists under one device key; malformed storage means default corner", () => {
    expect(MASCOT_POSITION_KEY).toBe("ai-teddy-position");
    const raw = serializeMascotPosition({ fx: 0.123456, fy: 0.9 });
    expect(parseMascotPosition(raw)).toEqual({ fx: 0.1235, fy: 0.9 });
    expect(parseMascotPosition(null)).toBeNull();
    expect(parseMascotPosition("not json")).toBeNull();
    expect(parseMascotPosition('{"fx":"x","fy":0.5}')).toBeNull();
    expect(parseMascotPosition('{"fx":2,"fy":-1}')).toEqual({ fx: 1, fy: 0 });
  });
});

describe("mascot panel anchoring + hint side", () => {
  it("panel opens above the resting corner disc, clamped inside", () => {
    const disc = { left: 1280 - 24 - MASCOT_SIZE, top: 800 - 24 - MASCOT_SIZE };
    const anchor = mascotPanelAnchor(disc, 380, 640, 1280, 800);
    expect(anchor.left).toBe(1280 - 24 - 380);
    expect(anchor.top + 640).toBeLessThanOrEqual(disc.top);
    expect(anchor.left).toBeGreaterThanOrEqual(MASCOT_MARGIN);
    expect(anchor.top).toBeGreaterThanOrEqual(MASCOT_MARGIN);
  });

  it("panel flips below a disc dragged to the top, never off-screen", () => {
    const anchor = mascotPanelAnchor({ left: 12, top: 12 }, 380, 640, 1280, 800);
    expect(anchor.top).toBe(12 + MASCOT_SIZE + 12);
    expect(anchor.left).toBe(MASCOT_MARGIN);
    expect(anchor.top + 640).toBeLessThanOrEqual(800 - MASCOT_MARGIN);
  });

  it("hint label sits toward screen centre, flipping near an edge", () => {
    expect(mascotHintSide(12, 390)).toBe("after");
    expect(mascotHintSide(390 - MASCOT_SIZE - 12, 390)).toBe("before");
  });
});

describe("mascot route allow/deny", () => {
  it("companion on platform + organizer surfaces", () => {
    for (const path of [
      "/",
      "/templates",
      "/solutions",
      "/solutions/egypt",
      "/halls",
      "/halls/new",
      "/help",
      "/privacy",
      "/agent",
      "/agent/approvals",
      "/home",
      "/events/new",
      "/events/abc-123",
      "/events/abc-123/guests",
      "/team",
    ]) {
      expect(mascotSurface(path), path).toBe("companion");
    }
  });

  it("never on guest invitation, door, check-in, or operator", () => {
    for (const path of [
      "/templates/sample/wedding", // WorldClass39: sample = formal guest view
      "/en/templates/sample/wedding",
      "/invite/abc-123",
      "/invite",
      "/door/abc-123",
      "/checkin/abc-123",
      "/operator",
      "/api/events",
      "/docs",
      "/eventual",
      "/homeward",
      null,
      undefined,
      "",
    ]) {
      expect(mascotSurface(path), String(path)).toBe("hidden");
    }
  });
});

describe("mascot wiring (source pins)", () => {
  const icon = read("src/features/ai-assistant/icon.tsx");
  const shell = read("src/features/ai-assistant/index.tsx");
  const css = read("src/app/globals.css");

  it("drag uses pointer capture; a drag suppresses the opening click", () => {
    expect(icon).toContain("setPointerCapture");
    expect(icon).toContain("isMascotDrag");
    expect(icon).toContain("consumeSuppressedClick");
    expect(icon).toContain("MASCOT_POSITION_KEY");
    expect(icon).toContain("mascotKeyboardDelta");
  });

  it("touch-action none lives on the disc only — no scroll-jacking", () => {
    const iconRule = css.match(/\.ai-icon \{[^}]*\}/)?.[0] ?? "";
    expect(iconRule).toContain("touch-action: none");
    expect(css.match(/touch-action: none/g)).toHaveLength(1);
  });

  it("idle bob is transform-only and reduced-motion stills it", () => {
    expect(css).toContain("@keyframes ai-teddy-bob");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.ai-icon-bob/,
    );
  });

  it("panel card anchors from the published vars on ≥768px", () => {
    expect(icon).toContain("--ai-panel-left");
    expect(icon).toContain("--ai-panel-top");
    expect(css).toContain("left: var(--ai-panel-left");
    expect(css).toContain("top: var(--ai-panel-top");
    // Phone stays the bottom sheet.
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s*\.ai-panel \{/);
  });

  it("full panel gate unchanged; companion tap goes to the room", () => {
    expect(shell).toContain("contextMatches && ai.open");
    expect(shell).toContain("mascotSurface(pathname)");
    expect(shell).toContain('router.push("/prepared#waiting")');
    // Reuses existing dictionary words only — no new keys (cap).
    expect(shell).toContain("dict.aiPanelIconLabel");
    expect(shell).toContain("dict.aiPanelHint");
  });
});
