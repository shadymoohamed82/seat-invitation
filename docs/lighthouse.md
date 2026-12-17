# Lighthouse CI

GitHub Actions runs Lighthouse CI on every push/PR against a scratch
production build seeded with the demo: landing (`/`),
templates gallery (`/templates`), and the wedding sample
(`/templates/sample/wedding`) — the public surfaces a stranger
judges first. One desktop-preset run per URL
(`.lighthouserc.json`, `numberOfRuns: 1`).

Gates: accessibility (error, minScore 0.90) and best-practices
(error, minScore 0.85) fail the job on regression; performance
(warn, 0.75) and SEO (warn, 0.85) are warnings until a stable
baseline exists, then they tighten. No stable baseline numbers
are recorded yet, so performance/SEO remain warn-level —
`partial` in the test inventory (`scripts/test-inventory.ts`),
pinned by `tests/test-inventory-gate.test.ts` so tightening (or
weakening) is a deliberate, recorded change. Reports upload as workflow
artifacts; nothing goes to public storage.

**Lighthouse is not load proof.** It measures one lab page load.
Whether the platform survives a real event night (hundreds of
guests, door scans, polling) is proven separately: the
connection budget (docs/connection-budget.md), pg-race proofs,
and the load scripts against a scratch database. Never quote a
Lighthouse score as capacity evidence.

The workflow file itself needs a browser upload to
`.github/workflows/ci.yml` (the GitHub App lacks Workflows
permission); `.lighthouserc.json` ships through the normal push.
