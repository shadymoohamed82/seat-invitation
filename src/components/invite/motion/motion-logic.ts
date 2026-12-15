/**
 * Invite motion system — pure specs (slice C, 2026-12-15).
 *
 * Research gate (study, never copy): premium invitation surfaces
 * (Mithaq-class seal ritual) + platform guidance agree — animate
 * transform/opacity only (compositor, no layout/paint), one
 * IntersectionObserver revealing once, reduced-motion = the still
 * design itself, never a hidden end-state. Libraries checked and
 * declined: canvas-confetti (ISC, ~7 kB gzip) and Motion (MIT,
 * far larger) both lose to ~zero JS for a once-per-visit ceremony
 * inside the /invite 173 kB gzip baseline (190 kB budget) — no new
 * dependency, no paid service, nothing to licence.
 *
 * Waheed: emotion first (the seal is the one distinct element;
 * motion serves it, never competes), calm/tactile/real (physical
 * press → crack → flap → card, no bounce carnival), choice diet
 * (motion never adds a step; revisit skips it entirely).
 */

/** Tap → settled hero. Hard ceiling: the whole ceremony ≤ 5 s. */
export const MOTION_MS = {
  sealPress: 140,
  sealCrack: 420,
  flapOpen: 680,
  cardRise: 760,
  staggerStep: 90,
  staggerSteps: 5,
  reveal: 700,
  timelineDraw: 1100,
  countdownTick: 450,
  celebration: 1900,
  micro: 180,
} as const;

/** Opening state lasts until the flap is up; card rises after. */
export const OPENING_MS = MOTION_MS.flapOpen;
export const CEREMONY_TOTAL_MS =
  OPENING_MS + MOTION_MS.cardRise + MOTION_MS.staggerStep * MOTION_MS.staggerSteps;

export type CelebrationMotif =
  | "diamond" // wedding / engagement / katb kitab — our divider diamond
  | "petal" // henna
  | "confetti" // birthday
  | "star" // graduation
  | "soft-dot" // baby shower
  | "ring-pulse"; // company / conference / unknown — restraint

export interface CelebrationSpec {
  motif: CelebrationMotif;
  /** Particle count; 0 = a single quiet ring pulse, no rain. */
  particles: number;
}

const CELEBRATIONS: Record<string, CelebrationSpec> = {
  wedding: { motif: "diamond", particles: 22 },
  engagement: { motif: "diamond", particles: 18 },
  "katb-kitab": { motif: "diamond", particles: 14 },
  henna: { motif: "petal", particles: 24 },
  birthday: { motif: "confetti", particles: 28 },
  graduation: { motif: "star", particles: 20 },
  "baby-shower": { motif: "soft-dot", particles: 16 },
};

/** Persona-true: a company dinner confirmation is not a birthday.
 *  Unknown/professional types get one gold ring pulse, no confetti. */
export function celebrationFor(eventType: string | null | undefined): CelebrationSpec {
  return CELEBRATIONS[eventType ?? ""] ?? { motif: "ring-pulse", particles: 0 };
}

export interface Particle {
  /** Horizontal start, % of the celebration band. */
  left: number;
  /** Fall distance, px. */
  fall: number;
  /** Sideways drift, px (sign alternates; RTL-safe, purely visual). */
  drift: number;
  rotate: number;
  delay: number;
  scale: number;
}

/** Deterministic particles (seeded by index): same render on server
 *  and client, no Math.random hydration mismatch, no layout reads. */
export function particles(count: number): Particle[] {
  return Array.from({ length: count }, (_, i) => {
    const r = (n: number) => {
      const x = Math.sin((i + 1) * 127.1 + n * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    return {
      left: 4 + r(1) * 92,
      fall: 120 + r(2) * 130,
      drift: (r(3) - 0.5) * 90,
      rotate: (r(4) - 0.5) * 320,
      delay: Math.round(r(5) * 420),
      scale: 0.7 + r(6) * 0.7,
    };
  });
}

/** Celebration plays once per browser session per event+guest;
 *  a revisit to the entry card is a document, not a party replay. */
export function celebrationKey(eventId: string, guestId: string): string {
  return `celebrated:${eventId}:${guestId}`;
}
