import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("Coherence44 — one visual system, light is light", () => {
  it("light and dark chrome are different designed grounds", () => {
    const tokens = read("src/app/tokens.css");
    expect(tokens).toContain("--chrome-bg: #f4ecdc");
    expect(tokens).toContain("--chrome-bg: #0a1712");
    expect(tokens).not.toContain("--p41-");
  });
  it("landing hero wears scene tokens, never a fixed dark ground", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain("linear-gradient(178deg, var(--scene-sky-top)");
    expect(css).not.toContain("--p41-");
  });
  it("no full-width teddy dock bar covers content", () => {
    expect(read("src/app/globals.css")).not.toContain("body:has(.ai-icon):not(:has(.wayfinding)):not(:has(.host-menu-bar))::after");
  });
});
