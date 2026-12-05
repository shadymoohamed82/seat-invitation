/**
 * v2.27 — the created host-link card must STAY at the top.
 *
 * Root cause (proven by instrumented repro, 2026-12-05 — CI run
 * #61 caught y=-122.5): the click that creates the event first
 * scrolls the "Create event" button into view, and under
 * `html { scroll-behavior: smooth }` that scroll is a SMOOTH
 * animation still in flight when create() runs. The instant
 * scrolls fight the compositor animation, and ~150–225ms after the
 * commit the animation's tail lands — one compositor step that
 * jumps the page to max scroll (scrollY 387, card y=-178.5), where
 * it STAYS. Disabling scroll anchoring did NOT stop it (2/10 repro
 * runs still failed); disabling smooth scrolling before the click
 * stopped it 10/10. The fix: pin the card instantly, re-pin on any
 * scroll that moves it out of [0, 200), re-pin once more after
 * 1000ms, and die on user interaction. The harness measures the
 * SETTLED position (same 0 <= y < 200 bound).
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pinCreatedHostLinkCard } from "@/components/new-event/useNewEventForm";

function fakeDoc(y: number | null) {
  const scrollIntoView = vi.fn();
  const card =
    y === null
      ? null
      : {
          getBoundingClientRect: () => ({ y }),
          scrollIntoView,
        };
  const doc = {
    querySelector: vi.fn(() => card),
  } as unknown as Document;
  return { doc, scrollIntoView };
}

describe("pinCreatedHostLinkCard", () => {
  it.each([0, 0.5, 100, 199.9])("y=%s is in range → no scroll", (y) => {
    const { doc, scrollIntoView } = fakeDoc(y);
    expect(pinCreatedHostLinkCard(doc)).toBe(true);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it.each([-178.5, -122.5, -0.1, 200, 250.5])(
    "y=%s is out of range → one instant scroll to the top",
    (y) => {
      const { doc, scrollIntoView } = fakeDoc(y);
      expect(pinCreatedHostLinkCard(doc)).toBe(true);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "instant",
        block: "start",
      });
    },
  );

  it("no card yet → false, no throw", () => {
    const { doc, scrollIntoView } = fakeDoc(null);
    expect(pinCreatedHostLinkCard(doc)).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("queries the created-host-link testid", () => {
    const { doc } = fakeDoc(0);
    pinCreatedHostLinkCard(doc);
    expect(
      (doc.querySelector as unknown as { mock: { calls: unknown[][] } })
        .mock.calls[0][0],
    ).toBe('[data-testid="created-host-link"]');
  });
});

describe("v2.27 watchdog + harness settle — source pins", () => {
  const hookSrc = fs.readFileSync(
    path.resolve(__dirname, "../src/components/new-event/useNewEventForm.ts"),
    "utf8",
  );
  const harnessSrc = fs.readFileSync(
    path.resolve(__dirname, "../scripts/verify-screens.ts"),
    "utf8",
  );

  it("layout effect re-pins on scroll, has a 1000ms backstop, dies on user interaction", () => {
    expect(hookSrc).toContain(
      'window.addEventListener("scroll", onScroll, true)',
    );
    expect(hookSrc).toContain("setTimeout");
    expect(hookSrc).toContain("1000");
    for (const ev of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      expect(hookSrc).toContain(`"${ev}"`);
    }
    expect(hookSrc).toContain("pinCreatedHostLinkCard(document)");
  });

  it("the v2.24 next-frame restore is gone — it re-armed the tail", () => {
    expect(hookSrc).not.toContain("requestAnimationFrame");
  });

  it("harness measures the settled position, bound unchanged", () => {
    expect(harnessSrc).toContain("stableMs");
    expect(harnessSrc).toContain("box.y < 0 || box.y >= 200");
  });
});
