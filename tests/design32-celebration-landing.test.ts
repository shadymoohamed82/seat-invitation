import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function token(css: string, name: string, dark = false): string {
  const scope = dark ? css.slice(css.indexOf("html.dark {", css.indexOf("Design32"))) : css.slice(css.indexOf("Design32"));
  const m = scope.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`missing token ${name}`);
  return m[1];
}

/**
 * Design32 Lane A — bold celebration landing (approved proposal
 * 2026-12-30): day-sky/night scene panel, huge bold+thin type,
 * arch portal, floating hall/door/RSVP/seat surfaces, one vivid
 * accent, bento proof size=hierarchy. Constants: EN/AR purity,
 * sample labelled, no invented proof, no automatic sending,
 * guest sees no price/lock, one primary step.
 */
describe("design32 celebration landing", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const header = read("src/components/design/PublicHeader.tsx");
  const tokens = read("src/app/tokens.css");
  const css = read("src/app/globals.css");
  const scene = css; // Product41: celebration layer deleted, pins are absence + survivors

  it("scene panel, two-line huge promise, worlds nav in header", () => {
    expect(count(page, "scene-panel")).toBe(0); // p41-hero replaced it
    expect(count(page, "p41-hero")).toBeGreaterThanOrEqual(1);
    expect(page).toContain("promise-bold");
    expect(page).toContain("promise-thin");
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(header).toContain("data-public-nav"); // Design40: one 56px row, no split nav
    expect(header).not.toContain("data-public-nav-desktop");
    expect(header).not.toContain("data-public-nav-mobile");
    expect(header).not.toContain('className="scene-nav');
    expect(header).toContain("currentPath"); // Coherence36 one nav grammar
    expect(scene).not.toContain(".scene-panel");
    expect(scene).not.toContain(".celebration");
    expect(scene).not.toContain(".bento-");
  });

  it("floating real surfaces: hall, door, RSVP — decorative; duplicate seat chip deleted (Defects42)", () => {
    for (const surface of ["hall", "door", "rsvp"])
      expect(artefact).toContain(`data-surface="${surface}"`);
    expect(artefact).not.toContain('data-surface="seat"');
    expect(count(artefact, 'aria-hidden="true"')).toBeGreaterThanOrEqual(5);
    expect(scene).toContain(".night-centre::before"); // arch portal survives
    expect(scene).toContain("prefers-reduced-motion: reduce");
    expect(scene).toContain('[dir="rtl"] .night-card-hall');
  });

  it("how-it-works deleted with the bento; scene + doors carry it", () => {
    expect(count(page, "data-bento-proof")).toBe(0);
    expect(count(page, "data-how-it-works")).toBe(0);
    expect(page).not.toContain("How it works");
    expect(page).toContain("sample night");
    expect(page).toContain("ليلة تجريبية");
    expect(count(page, "nothing is ever sent for you")).toBe(1);
    expect(page).not.toMatch(/trusted by|testimonial|rated \d/i);
  });

  it("one primary step, vivid scene tokens AA in light and dark", () => {
    expect(count(page + artefact, "btn-primary")).toBe(1);
    expect(count(page + artefact, "data-landing-primary")).toBe(1);
    expect(scene.slice(scene.indexOf(".night-scene"), scene.indexOf(".night-caption"))).not.toMatch(/#[0-9a-fA-F]{6}/);
    // Light: ink/muted on sky, vivid pair, tile pairs.
    expect(contrast(token(tokens, "--scene-ink"), token(tokens, "--scene-sky-top"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--scene-muted"), token(tokens, "--scene-sky-mid"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--vivid-ink"), token(tokens, "--vivid"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--scene-blue-ink"), token(tokens, "--scene-blue"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--scene-deep-ink"), token(tokens, "--scene-deep"))).toBeGreaterThanOrEqual(4.5);
    // Dark: ink/muted/vivid on night sky.
    expect(contrast(token(tokens, "--scene-ink", true), token(tokens, "--scene-sky-top", true))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--scene-muted", true), token(tokens, "--scene-sky-top", true))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, "--vivid", true), token(tokens, "--scene-sky-top", true))).toBeGreaterThanOrEqual(4.5);
  });
});
