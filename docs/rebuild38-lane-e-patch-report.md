# Rebuild38 Lane E — patch report (pushed in Rebuild38 union `84abc96`, no PASS)

Base `585bfa1`, clone `~/tmp-verify/rebuild38/lane-e`.
Owned: shared tokens/globals/identity safeguards, docs, tests,
journey harness script. No page lane, no backend, no deferred flip.

## Changed files

- `src/app/tokens.css` — named stacking scale `--z-sticky:40`,
  `--z-overlay:59`, `--z-panel:60`, `--z-panel-raised:61`,
  `--z-nav-mobile:65`, `--z-menu:70`, `--z-skip:100` (exact
  pre-existing values, naming not restacking); `--target-min`
  alias of `--touch-min`; `--measure-max:72ch`.
- `src/app/globals.css` — 8 magic `z-index` (59/60/61/65/70)
  replaced with the tokens, values unchanged.
- `src/app/identity.css` — 2 magic `z-index` (40/100) tokenised;
  appended Lane E safeguards: state-notice/field-error long-word
  wrap, forced-colors legibility for state grammar + focus ring
  (`Highlight`), reduced-transparency backdrop removal. No new
  colour, motion or identity.
- `scripts/journey-measure.mjs` — journey time/steps/error/overflow
  harness: 6 persona journeys, pure scoring, read-only live mode
  via `BASE_URL` (never sends/submits), plan-only without it.
- `tests/rebuild38-lane-e-system.test.ts` — 7 tests: stacking scale
  + no magic z≥40 in rule layers, forced-colors/reduced-motion
  safeguards, 38-route loading-state inventory with named redirect
  exceptions, EN/AR key parity + no empty strings, harness scoring
  + persona coverage.
- `docs/rebuild38-lane-e-audit.md` — full inventory, clutter/fake/
  error metrics, research accounting, system gaps, art gate, NOT-done.
- `docs/rebuild38-lane-e-patch-report.md` — this file.

## Evidence

- Targeted vitest: 5 files / 47 tests passed
  (`rebuild38-lane-e-system` 7, `visual-system-tokens` 12,
  `shape-sa-tokens` 9, `motion-tokens-patterns` 12,
  `detail30-motion-states-docs` 7).
- `node scripts/journey-measure.mjs` plan-only mode prints the
  6 journeys with budgets.
- `tsc --noEmit` exit 0 (after removing one unused
  `@ts-expect-error` the first run caught — named, fixed, rerun).
- Screenshots (en/ar × light/dark, 390 + 1280) via
  `scripts/lane-e-state-screens.mjs`: overflow 0px all four, long
  host-typed word wraps, AR screenshot read visually. The PNGs are
  local evidence only — not committed (snapshot push is UTF-8
  only); regenerate with the script. State-grammar proof only,
  not a product screenshot pass.

## NOT done

Live journey run and full-suite proof at lane time (union, push
and CI followed under standing authorization); page-lane art,
inline-style migration (865), dead-CSS deletion (~90 classes),
`<div onClick>` semantics (5), axe CI wiring. Verdict: provisional
system slice only — **not PASS**, Shady's eyes/phone decide.
