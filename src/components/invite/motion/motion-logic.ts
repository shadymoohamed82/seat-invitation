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
  celebration: 1200, // Transform3 arch+seal moment
  micro: 180,
} as const;

/** Opening state lasts until the flap is up; card rises after. */
export const OPENING_MS = MOTION_MS.flapOpen;
export const CEREMONY_TOTAL_MS =
  OPENING_MS + MOTION_MS.cardRise + MOTION_MS.staggerStep * MOTION_MS.staggerSteps;
