import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("visual feeding 2 — modern wayfinding + loading family", () => {
  it("mobile bottom bar with safe-area and labelled icons", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain("env(safe-area-inset-bottom)");
    expect(css).toContain(".wayfinding-link.is-active::after");
    expect(css).toContain(".wayfinding-link:focus-visible");
  });
  it("consistent icon stroke in wayfinding", () => {
    // check12-b: wayfinding items render through FrameNavItem (one stroke, every frame).
    expect(read("src/components/HostHeader.tsx")).toContain("FrameNavItem");
    expect(read("src/components/design/FrameNavItem.tsx")).toContain("strokeWidth={1.8}");
  });
  it("global loading skeleton exists, reduced-motion still", () => {
    expect(read("src/app/loading.tsx")).toContain("loading-arch");
    expect(read("src/app/identity.css")).toContain(
      "@media (prefers-reduced-motion:reduce){.loading-arch-mark{animation:none}}",
    );
  });
});
