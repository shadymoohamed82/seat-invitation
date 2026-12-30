/**
 * D1 (living-demo re-verify §7) — the print target did not paint.
 *
 * The dashboard's `<main>` carries class `rise`
 * (src/components/Dashboard.tsx), and `.rise` is
 * `animation: rise 0.5s ease both` — the `both` fill leaves a
 * permanent computed transform on `<main>`, which makes it the
 * containing block for the absolutely positioned #print-cards /
 * #print-plan. The print collapse rule then sets `<main>` to
 * height 0 + overflow hidden, clipping the print target to
 * nothing: print-media screenshots were blank white even though
 * the DOM and computed styles were correct.
 *
 * Fix: one print-media rule neutralizing the `.rise` animation,
 * following the existing `prefers-reduced-motion` precedent in
 * the same stylesheet (which already sets `.rise` to
 * `animation: none`). With the animation off in print media the
 * transform goes back to none, the print target is positioned
 * against the page again, and the cards paint — while the
 * entrance still plays on screen.
 *
 * These pins read the stylesheet as text, the same way
 * tests/design-tokens.test.ts pins globals.css.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync(
  path.join(__dirname, "..", "src", "app", "globals.css"),
  "utf8",
);
// Strip block comments — the fix's own comment names `.rise` and
// `animation`, and must not trip (or satisfy) the pins.
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The text of the first `@media <query>` block in the stylesheet. */
function mediaBlock(query: string): string {
  const start = stripped.indexOf(`@media ${query}`);
  expect(start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = start; i < stripped.length; i++) {
    if (stripped[i] === "{") depth++;
    if (stripped[i] === "}") {
      depth--;
      if (depth === 0) return stripped.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated @media ${query} block`);
}

describe("D1 — print media neutralizes the .rise entrance animation", () => {
  it("a @media print rule sets .rise to animation: none", () => {
    const print = mediaBlock("print");
    expect(print).toMatch(/\.rise\s*\{\s*animation:\s*none;\s*\}/);
  });

  it("the print rule comes after the screen .rise rule, so it wins at equal specificity", () => {
    // Media queries add no specificity: `.rise` in @media print
    // and the base `.rise` are both (0,1,0), so source order
    // decides. If the print block ever moves above the base rule,
    // the entrance animation would win in print again and the
    // print target would clip to nothing.
    expect(stripped.indexOf("@media print")).toBeGreaterThan(
      stripped.indexOf(".rise {"),
    );
  });

  it("the screen .rise rule still plays the entrance animation", () => {
    // The fix must not change screen behaviour: the entrance
    // motion stays exactly as it is.
    const base = stripped.slice(
      stripped.indexOf(".rise {"),
      stripped.indexOf("}", stripped.indexOf(".rise {")) + 1,
    );
    expect(base).toContain("animation: rise var(--motion-enter) var(--ease-enter) both;");
  });

  it("the prefers-reduced-motion precedent still neutralizes .rise", () => {
    const reduced = mediaBlock("(prefers-reduced-motion: reduce)");
    expect(reduced).toMatch(/\.rise,/);
    expect(reduced).toContain("animation: none;");
  });
});
