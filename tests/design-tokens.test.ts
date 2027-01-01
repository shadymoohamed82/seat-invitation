/**
 * Design tokens (v2.23, Scope 2): the venue theme is the single
 * source of truth — components take gold/surface/ink from the
 * venue's preview theme, never from hardcoded brand hex. Hardcoded
 * #C9A227 was the WRONG gold for the Metropolitan venues (#D4AF37),
 * #8A6D1B taglines failed contrast on dark themes, and #FAF6EF /
 * #FFFDF8 panels stayed cream in dark mode while everything else
 * went dark ("pages sometimes change colour").
 *
 * Deliberately NOT covered here (documented, not an oversight):
 * - DuplicateForm + formFields: no venue theme in scope (the
 *   duplicate page carries no theme; formFields is generic), so
 *   their hairline borders stay brand gold.
 * - The #8A1A2D / #B3261E reds: semantic danger tokens, not venue
 *   colours.
 * - globals.css: the brand tokens are DEFINED there (:root vars);
 *   the pin is that .btn-primary consumes the vars, not literals.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..", "src");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");
// Strip block + line comments — the "never hardcode" comments name
// the hex values, and must not trip the pin.
const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

const TOKEN_FIXED = [
  "components/new-event/StepShape.tsx",
  "components/new-event/StepLook.tsx",
  "components/new-event/EventDetails.tsx",
  "components/new-event/StepReview.tsx",
  "components/new-event/StepDescribe.tsx",
  "components/new-event/VenuePhotoSection.tsx",
  "components/new-event/CreatedPanel.tsx",
];

describe("v2.23 tokens — no hardcoded brand hex in themed components", () => {
  it.each(TOKEN_FIXED)("%s takes colours from the venue theme", (file) => {
    const code = stripComments(read(file));
    for (const hex of ["#C9A227", "#8A6D1B", "#FAF6EF", "#FFFDF8"]) {
      expect(code).not.toContain(hex);
    }
    expect(code).toContain("previewTheme");
  });

  it("tokens.css defines the brand tokens once and .btn-primary uses them (S9)", () => {
    const css = read("app/tokens.css") + read("app/globals.css");
    for (const v of ["--brand-gold:", "--brand-ink:", "--brand-ivory:", "--brand-paper:"]) {
      expect(css).toContain(v);
    }
    const btn = css.slice(css.indexOf("\n.btn-primary,"), css.indexOf(".btn-primary:hover")); // Coherence36 Lane D: one merged primary rule
    // Rebuild slice B, stronger: the primary is FILLED gold —
    // ink-on-gold pair on the brand-gold fill, never the old
    // dark slab with ivory text and a gold edge.
    expect(btn).toContain("background: var(--cta-bg)"); // S9 Tier 3, resolves to brand gold
    expect(btn).toContain("color: var(--cta-ink)");
    expect(btn).not.toContain("background: var(--brand-ink)");
    expect(btn).not.toContain("var(--brand-ivory)");
    expect(btn).not.toMatch(/#[0-9a-f]{6}/i);
  });
});

/**
 * F-A (v2.24): a themed surface needs its themed ink. In light mode
 * a Gala/Cabaret panel is a dark surface under dark body ink, so
 * every word on it vanished — the fix is `color: <theme>.ink` in
 * the same style object that sets the surface. This pin scans the
 * create-flow files (the only flow whose root sets no colour — the
 * dashboard, invite, settings and general-link roots all set
 * background + colour together, so their panels inherit and need no
 * per-panel colour). Inner boxes that only hold the seat map (bg)
 * or a glyph with its own colour are not surfaces with text, so only
 * `.surface` backgrounds are pinned.
 */
describe("F-A — themed surface ⇒ themed ink in the create flow", () => {
  it.each(TOKEN_FIXED)("%s sets ink wherever it sets a themed surface", (file) => {
    const code = stripComments(read(file));
    // Every `background: <theme>.surface` must be followed, inside
    // the same style object, by a `color:` (the themed ink).
    const surfaceBg = /background:[^,}\n]*\.surface/g;
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = surfaceBg.exec(code)) !== null) {
      count++;
      const rest = code.slice(m.index);
      const close = rest.indexOf("}}");
      expect(close, `${file}: surface style never closes`).toBeGreaterThan(0);
      expect(
        rest.slice(0, close),
        `${file}: themed surface without themed ink near: ${m[0]}`,
      ).toContain("color:");
    }
    expect(count, `${file}: expected at least one themed surface`).toBeGreaterThan(0);
  });
});
