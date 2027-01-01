import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Efficiency37 motion libraries integrated, not patched after", () => {
  it("no animation library hides product: Motion removed, own Reveal visible by default", () => {
    // WorldClass39: the Motion reveal started catalogue cards
    // invisible on a phone (blank half-screen). Removing its
    // only consumer orphaned the component + dependency, so
    // both are deleted — one own motion system, content is
    // visible unless armed below the fold, never gated.
    expect(read("src/app/templates/page.tsx")).not.toContain("MotionReveal");
    expect(read("package.json")).not.toContain('"motion"');
    const reveal = read("src/components/design/Reveal.tsx");
    expect(reveal).toContain("visible by default; motion never gates reading");
    expect(reveal).toContain("prefers-reduced-motion: reduce");
  });
  it("dnd kit orders studio programme with keyboard + localized announcements", () => {
    const c = read("src/components/studio/ProgrammeOrder.tsx");
    expect(c).toContain("KeyboardSensor");
    expect(c).toContain("PointerSensor");
    expect(c).toContain("announcements");
    expect(c).toContain("arrayMove");
    // Rebuild38: details fields extracted — the chain is
    // StudioClient → StudioDetails → ProgrammeOrder, and row
    // identity/undo ride with the dnd integration.
    expect(read("src/components/studio/StudioClient.tsx")).toContain("<StudioDetails");
    expect(read("src/components/studio/StudioDetails.tsx")).toContain("<ProgrammeOrder");
    expect(c).toContain("data-studio-programme-undo");
    expect(read("package.json")).toContain('"@dnd-kit/core"');
  });
  it("rejected libraries stay out of dependencies", () => {
    const pkg = read("package.json");
    for (const name of ["motion", "number-flow", "liquid-glass", "magicui", "react-bits", "animate-ui", "affectui", "bezier-easing"]) {
      expect(pkg).not.toContain(name);
    }
  });
});
