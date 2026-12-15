/**
 * Invite motion system (slice C, 2026-12-15): seal physics,
 * envelope/card reveal, countdown tick, scroll reveals, programme
 * timeline draw, per-occasion RSVP celebration, micro-interactions.
 * Gates: transform/opacity ONLY, reduced-motion stills fully
 * visible, ceremony ≤ 5 s, skip on revisit, zero new dependencies
 * (invite 173 kB gzip baseline / 190 kB budget untouched by libs).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CEREMONY_TOTAL_MS,
  MOTION_MS,
  celebrationFor,
  celebrationKey,
  particles,
} from "@/components/invite/motion/motion-logic";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");
const MOTION_CSS = "src/components/invite/motion/motion.module.css";
const CEREMONY_CSS = "src/components/invite/wedding-ceremony.module.css";

/** Every property named inside @keyframes or a transition value. */
function animatedProperties(css: string): string[] {
  const props = new Set<string>();
  for (const block of css.matchAll(/@keyframes[^{]+\{([\s\S]*?)\n\}/g)) {
    for (const decl of block[1].matchAll(/^\s*([a-z-]+)\s*:/gm)) props.add(decl[1]);
  }
  for (const t of css.replace(/cubic-bezier\([^)]*\)/g, "ease").matchAll(/transition:\s*([^;]+);/g)) {
    for (const part of t[1].split(",")) {
      const name = part.trim().split(/\s+/)[0];
      if (name && name !== "none") props.add(name);
    }
  }
  return [...props];
}

describe("motion specs: short, physical, under the ceiling", () => {
  it("whole ceremony (tap → settled) is ≤ 5 s and ≥ a real ritual", () => {
    expect(CEREMONY_TOTAL_MS).toBeLessThanOrEqual(5000);
    expect(CEREMONY_TOTAL_MS).toBeGreaterThan(1200);
    expect(MOTION_MS.celebration).toBeLessThanOrEqual(2000);
    expect(MOTION_MS.micro).toBeLessThanOrEqual(200);
  });

  it("celebration is persona-true per occasion, restrained for work", () => {
    expect(celebrationFor("wedding").motif).toBe("diamond");
    expect(celebrationFor("henna").motif).toBe("petal");
    expect(celebrationFor("birthday").motif).toBe("confetti");
    expect(celebrationFor("graduation").motif).toBe("star");
    expect(celebrationFor("baby-shower").motif).toBe("soft-dot");
    for (const pro of ["conference", "annual-dinner", null, undefined, "custom"]) {
      expect(celebrationFor(pro)).toEqual({ motif: "ring-pulse", particles: 0 });
    }
    for (const t of ["wedding", "birthday", "henna"]) {
      expect(celebrationFor(t).particles).toBeLessThanOrEqual(28);
    }
  });

  it("particles are deterministic and bounded (no hydration drift)", () => {
    expect(particles(22)).toEqual(particles(22));
    for (const p of particles(28)) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left).toBeLessThanOrEqual(100);
      expect(p.delay).toBeLessThanOrEqual(500);
    }
    expect(celebrationKey("e1", "g1")).not.toBe(celebrationKey("e1", "g2"));
  });
});

describe("CSS gates: transform/opacity only, stills visible", () => {
  it.each([MOTION_CSS, CEREMONY_CSS])("%s animates nothing else", (file) => {
    const props = animatedProperties(read(file));
    expect(props.length).toBeGreaterThan(0);
    expect(props.filter((p) => p !== "transform" && p !== "opacity")).toEqual([]);
  });

  it("reduced motion: reveals/timeline forced visible, motion off", () => {
    const css = read(MOTION_CSS);
    const reduced = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(reduced).toContain("opacity: 1");
    expect(reduced).toContain("transform: none");
    expect(reduced).toContain("animation: none");
    // Hidden start states exist only when JS arms them (no-JS visible).
    expect(css).toContain(".armed [data-reveal]");
    expect(css).not.toMatch(/^\[data-reveal\]\s*\{[^}]*opacity:\s*0/m);
    expect(read(CEREMONY_CSS)).toContain("prefers-reduced-motion");
  });

  it("seal physics: press, hover lift, crack, flap with perspective", () => {
    const css = read(CEREMONY_CSS);
    expect(css).toContain(".envelope:active .seal");
    expect(css).toContain("ceremony-seal-crack");
    expect(css).toContain("perspective: 900px");
    expect(css).toContain("rotateX(78deg)");
  });
});

describe("wiring: minimal hooks, skip on revisit, no new deps", () => {
  it("ceremony uses reveal/timeline/stagger/pressable + instant skip", () => {
    const src = read("src/components/invite/WeddingCeremony.tsx");
    for (const hook of ["useReveal", "motion.stagger", "motion.timelineLine",
      "motion.timelineItem", "motion.pressable", "data-reveal", "OPENING_MS"]) {
      expect(src).toContain(hook);
    }
    expect(src).toContain("setInstant(true)"); // return visit: no replay
  });

  it("countdown tick + celebration are hooked, once per session", () => {
    expect(read("src/components/wedding-film/WeddingFilmSection.tsx"))
      .toContain("TickNumber");
    expect(read("src/components/invite/EntryCard.tsx")).toContain("<Celebration");
    const cel = read("src/components/invite/motion/Celebration.tsx");
    expect(cel).toContain("sessionStorage");
    expect(cel).toContain("prefersReducedMotion");
    expect(cel).toContain("aria-hidden");
  });

  it("package.json gained no animation/confetti dependency", () => {
    const pkg = JSON.parse(read("package.json"));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /motion|confetti|gsap|anime|framer|lottie/.test(d)))
      .toEqual([]);
  });
});
