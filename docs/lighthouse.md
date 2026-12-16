# Lighthouse CI

GitHub Actions runs Lighthouse CI on every push/PR against a
scratch production build: landing, templates gallery, and the
wedding sample — the public surfaces a stranger judges first.

Gates: accessibility and best-practices are errors (regression
fails the job); performance and SEO are warnings until a stable
baseline exists, then they tighten. Reports upload as artifacts.

**Lighthouse is not load proof.** It measures one lab page load.
Whether the platform survives a real event night (hundreds of
guests, door scans, polling) is proven separately: the
connection budget (docs/connection-budget.md), pg-race proofs,
and the load scripts against a scratch database. Never quote a
Lighthouse score as capacity evidence.

The workflow file itself needs a browser upload to
`.github/workflows/ci.yml` (the GitHub App lacks Workflows
permission); `.lighthouserc.json` ships through the normal push.
