/**
 * Design-depth C pins: invitation + Christmas + bear motion craft.
 * Source-scan precedent (no DOM setup): Winter Arch material is
 * keyed by the couple's chosen designId from the feed, the bear
 * stays nameless and off the formal wedding face, Christmas has
 * no tree cliché, and every new animation is compositor-only
 * (transform/opacity) and still under prefers-reduced-motion.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

const ceremony = read("src/components/invite/WeddingCeremony.tsx")
  + read("src/components/invite/WeddingSealedEnvelope.tsx"); // envelope extracted 2026-12-20
const ceremonyCss = read("src/components/invite/wedding-ceremony.module.css");
const christmas = read("src/components/design/ChristmasEdition.tsx");
const identity = read("src/app/identity.css");
const mascot = read("src/components/mascot/SeatMascot.tsx");

/** Layout properties must never appear inside @keyframes. */
function keyframeBodies(css: string): string[] {
  const bodies: string[] = [];
  const re = /@keyframes\s+[\w-]+\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    bodies.push(css.slice(re.lastIndex, i));
  }
  return bodies;
}

describe("design-depth C craft", () => {
  it("winter-arch material keys off the chosen design, nothing forced", () => {
    expect(ceremony).toContain('rich?.designId === "winter-arch"');
    expect(ceremony).toContain("styles.winter");
    expect(ceremonyCss).toContain(".winter .veil");
    expect(ceremonyCss).toContain(".winterSnow");
    // Sample passes its picked design into the same ceremony.
    expect(read("src/components/invite/WeddingSampleCeremony.tsx")).toContain(
      "designId: design.id",
    );
  });

  it("bear never on the formal wedding face, and has no name", () => {
    expect(ceremony).not.toContain("SeatMascot");
    expect(christmas).not.toContain("SeatMascot");
    expect(mascot.toLowerCase()).not.toContain("qaws");
    expect(mascot).toContain("no name");
  });

  it("christmas is cinematic arch/candlelight, no tree cliché", () => {
    expect(christmas).toContain("xmas-lantern");
    expect(christmas).toContain("xmas-svg-reflection");
    expect(christmas.toLowerCase()).not.toMatch(/christmas tree|🎄|🎅/);
    expect(identity).toContain(".xmas-scene::after");
  });

  it("seal/veil/typography craft present, names scale with card", () => {
    // Invite35 worlds: names scale per world voice, exact clamps.
    // Product41 stronger: names larger still, RTL clamp named.
    expect(ceremonyCss).toContain("font-size: clamp(3.4rem, 16vw, 4.6rem)");
    expect(ceremonyCss).toContain("font-size: clamp(3rem, 14vw, 4.1rem)");
    expect(ceremonyCss).toContain("font-size: clamp(2.7rem, 13vw, 3.7rem)"); // Product41 Dusk, larger
    expect(ceremonyCss).toContain(".eyebrowRow");
    expect(ceremonyCss).toContain(".worldLinen .names");
    expect(ceremonyCss).toContain(".worldKosha .names");
    expect(ceremonyCss).toContain(".worldDusk .names");
    // Arabic names: taller line-height, never letterspaced.
    expect(ceremonyCss).toContain('html[dir="rtl"]) .names');
  });

  it("all keyframes in owned CSS are transform/opacity only", () => {
    for (const css of [ceremonyCss, identity]) {
      for (const body of keyframeBodies(css)) {
        expect(body).not.toMatch(
          /(^|[;{]\s*)(width|height|top|left|right|bottom|margin|padding|inset)\s*:/,
        );
      }
    }
  });

  it("reduced-motion stills the new motion", () => {
    expect(ceremonyCss).toContain(
      "@media (prefers-reduced-motion: reduce)",
    );
    const tail = identity.slice(identity.indexOf("Design-depth C"));
    expect(tail).toContain("prefers-reduced-motion: no-preference");
    expect(tail).toContain("prefers-reduced-motion: reduce");
    expect(tail).toContain(".mascot-eyes");
  });

  it("no new guest copy: no price/lock/jargon introduced", () => {
    for (const src of [ceremony, christmas, mascot]) {
      expect(src.toLowerCase()).not.toMatch(
        />[^<]*(price|locked|upgrade now)[^<]*</,
      );
    }
  });
});
