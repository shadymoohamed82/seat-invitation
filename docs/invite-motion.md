# Invite motion system (slice C, 2026-12-15)

Beautiful motion, zero libraries. Research gate: Mithaq-class seal
rituals and platform guidance agree — transform/opacity only, one
IntersectionObserver revealing once, reduced-motion = the still
design. Libraries checked and declined: canvas-confetti (ISC,
~7 kB gzip) and Motion (MIT, far larger) lose to CSS for a
once-per-visit ceremony inside the /invite budget (173 kB gzip
baseline, 190 kB gate — `scripts/bundle-budgets.json`).

Waheed checks: emotion first (the seal is the one distinct element;
motion serves it), measured 60-30-10 (gold particles/hairlines are
the 10%), one next step (motion never adds a step or a competing
CTA), choice diet (nothing to configure), calm/tactile/real
(physical press → crack → flap → card; no bounce carnival).

## Spec (source of truth: `src/components/invite/motion/motion-logic.ts`)

| Moment | Motion | Duration |
|---|---|---|
| Seal press | scale 0.92 under thumb, spring settle; hover lift 1.045 | 140 ms |
| Seal crack | press → pop 1.10 + rotate → lift away; inner hairline splits | 680 ms |
| Envelope flap | rotateX 78° in 900 px perspective, delayed behind crack | 680 ms |
| Card reveal | hero children stagger 90 ms × 5, names first, reply last | 760 ms |
| **Tap → settled** | | **≈1.9 s (ceiling 5 s, tested)** |
| Countdown tick | only the changed unit settles from above; no seconds | 450 ms |
| Scroll reveal | translateY 22 px + fade, once, IO threshold 0.12 | 700 ms |
| Programme timeline | hairline draws scaleY, moments stagger in | 1100 ms |
| RSVP celebration | per-occasion motif, once per session (below) | 1900 ms |
| Micro | pressable hover −1 px / active 0.97; gallery lift −4 px | 180/420 ms |

## Celebration by occasion (persona-true, tasteful)

Wedding/engagement/katb kitab: gold diamonds (our divider diamond,
14–22). Henna: petals (24). Birthday: confetti (28). Graduation:
stars (20). Baby shower: soft dots (16). Company/conference/unknown:
one quiet gold ring pulse, **no rain** — a work confirmation is not
a birthday. Particles are deterministic (seeded, no hydration
drift), `aria-hidden`, pointer-events none, never cover or delay
the confirmation, and play once per browser session per event+guest.

## Accessibility & performance contract

- **Transform/opacity only** — a test parses both CSS files and
  fails on any other animated property (the old equaliser animated
  `height`; now `scaleY`).
- **Reduced motion = stills**: reveals/timeline forced visible,
  celebration/tick/stagger off, seal static. Content is never
  hidden behind an animation that will not run.
- **No-JS = visible**: hidden start states exist only under the
  `.armed` class the hook adds in a layout effect; above-fold
  elements settle instantly, never flash-hide.
- **Skip on revisit**: return visits land open with `.still` —
  no ceremony, no reveals, no celebration replay.
- **RTL**: left/right reveals mirror under `[dir="rtl"]`; particle
  drift is purely visual. EN/AR copy untouched by this slice.
- **Perf**: no dependency, ~1 kB gzip of CSS+logic (measured in the
  build report); `will-change` only on the 1.9 s particles.
