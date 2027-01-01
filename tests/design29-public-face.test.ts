import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Design32 Lane A — bold celebration scene (supersedes Design29). Real product
 * surfaces in a framed night scene (sealed invitation centre,
 * hall miniature + door ticket floating in perspective, organizer
 * verdict above), persona doors as calm bento. No invented
 * numbers/testimonials/logos; one gold CTA; RTL mirrors the arc;
 * reduced-motion stills the float.
 */
describe("design29 public face: spatial night scene, honest proof", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const css = read("src/app/globals.css");
  const scene = css.slice(css.indexOf("perspective: 1100px") - 200); // Product41 dead layer banner deleted

  it("scene carries the four real surfaces, side cards decorative", () => {
    expect(count(artefact, "data-night-scene")).toBe(1);
    expect(artefact).toContain('data-surface="hall"');
    expect(artefact).toContain('data-surface="door"');
    expect(artefact).toContain("night-verdict");
    expect(artefact).toContain("night-hall-map");
    expect(artefact).toContain("night-ticket");
    // Decorative proof never enters the a11y tree or tab order.
    for (const cls of ["night-verdict", "night-card-hall", "night-card-door"])
      expect(artefact).toContain(`aria-hidden="true"`);
    expect(count(artefact, 'aria-hidden="true"')).toBeGreaterThanOrEqual(3);
    expect(artefact).not.toContain("tabIndex");
  });

  it("verdict copy EN+AR, no invented numbers or proof claims", () => {
    expect(page).toContain("Tonight, handled calmly");
    expect(page).toContain("الليلة ماشية بهدوء");
    expect(page).not.toMatch(/trusted by|testimonial|rated \d/i);
    // Labels reuse the organizer rows — no second vocabulary.
    expect(page).toContain("hallLabel: copy.organizerRows[1][0]");
    expect(page).toContain("doorLabel: copy.organizerRows[2][0]");
  });

  it("one gold CTA, perspective arc mirrors under RTL, motion safe", () => {
    expect(count(page + artefact, "btn-primary")).toBe(1);
    expect(scene).toContain("perspective: 1100px");
    expect(scene).toContain("rotateY(16deg)");
    expect(scene).toContain('[dir="rtl"] .night-card-hall');
    expect(scene).toContain("prefers-reduced-motion: reduce");
    expect(scene).toContain("animation: none");
    // Tokens only in the new scene CSS — no invented hex palette.
    expect(scene).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(scene).toContain("var(--scene-surface)"); // Product41 sky tokens live in tokens.css
    expect(scene).toContain("var(--vivid)");
  });

  it("persona doors: bento visuals decorative, worlds separated", () => {
    expect(count(page, 'p41-door"')).toBe(3); // Product41 photo doors
    expect(count(page, "<PersonaPhoto")).toBeGreaterThanOrEqual(3);
    expect(count(page, "data-entrance=")).toBe(3); // Product41: my occasion / organize / company-venue
    expect(page).toContain('data-entrance="company-venue"');
  });
});
