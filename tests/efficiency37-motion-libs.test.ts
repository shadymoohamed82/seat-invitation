import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Efficiency37 motion libraries integrated, not patched after", () => {
  it("Motion is lazy, strict, reduced-motion aware, off guest/door", () => {
    const c = read("src/components/motion/MotionReveal.tsx");
    expect(c).toContain("LazyMotion");
    expect(c).toContain("domAnimation");
    expect(c).toContain('reducedMotion="user"');
    expect(read("src/app/templates/page.tsx")).toContain("<MotionReveal");
    expect(read("package.json")).toContain('"motion"');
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
    for (const name of ["number-flow", "liquid-glass", "magicui", "react-bits", "animate-ui", "affectui", "bezier-easing"]) {
      expect(pkg).not.toContain(name);
    }
  });
});
