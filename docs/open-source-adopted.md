# Open source adopted — market-readiness round (2026-12-17)

Shady's instruction: use open source wherever it genuinely helps,
study never copy, check licences, honest accounting. This round
evaluated the candidates below against what already runs
(Playwright visual specs, Lighthouse CI via
`treosh/lighthouse-ci-action` with an accessibility gate, CodeQL,
Dependabot, `scripts/check-bundle-budget.mjs`, `scripts/k6/`) and
adopted exactly one in that round; axe-core was adopted later (2026-12-22, below).

## Adopted: knip 6.56.2 (ISC)

Dead files, unused/unlisted dependencies, unlisted binaries and
unresolved imports were the one market-readiness surface with no
check at all, in a codebase many agents edit in parallel. Knip is
the maintained standard for this in TypeScript (Next.js and Vitest
plugins know our entry points), ISC-licensed, dev-only, no
telemetry, no network at run time. Cost, honestly: ~1.7 MB
unpacked and 62 extra `package-lock.json` entries (mostly
per-platform `oxc-parser`/`oxc-resolver` bindings) — install-time
only, nothing ships to guests.

Wiring (config lives in `package.json#knip`, no new config file):

- `npm run check:deadcode` — the gate: knip over `files,
  dependencies, unlisted, binaries, unresolved`, zero issues or
  it exits non-zero.
- `npm run check:deadcode:report` — full report, never fails:
  unused exports/types and circular dependencies are a known
  baseline (below), not yet a gate.
- `tests/deadcode-knip.test.ts` pins the version, gate scope and
  every ignore entry, so widening an ignore is a reviewed act.

What it found on first run (unconfigured, 2026-12-17): 11 unused
files, 2 unused dependencies, 1 unlisted dependency, 1 unlisted
binary, 104 unused exports, 74 unused exported types, 2 duplicate
exports, 3 circular-dependency groups. Triage:

- **Real, fixed here:** `@ai-sdk/react` was a runtime dependency
  imported nowhere — removed (with its `swr`, `pkce-challenge`,
  `throttleit`, `@ai-sdk/mcp` lock entries).
- **False positives, named ignores with reasons:** `sharp`
  (Next.js image optimization loads it at runtime; `next/image`
  is used, no source import exists by design),
  `postcss-load-config` (JSDoc type only in `postcss.config.js`),
  `k6` (module provided by the k6 binary for
  `scripts/k6/night-300.js`), `openssl` (system binary spawned by
  `tests/pg-tls.test.ts`), `src/lib/shared/index.ts` (barrel that
  carries the layering rule and re-exports nothing on purpose),
  and `scripts/**` declared as entry points because ops scripts
  are run by hand or from CI, not imported.
- **Baseline, not gated yet:** 104 unused exports / 74 unused
  types (many are deliberate barrel/public-API surface of feature
  `index.ts` files) and 3 circular groups
  (`seating → guests → events → venues/booking`,
  `db ↔ migrations`, `guests → events → duplicate`). Cleaning
  these is source work for a later round; the report script keeps
  them visible and countable so the numbers only move down.

Proof: gate exits 0 clean; planting a dead
`src/lib/__deadcode_probe__.ts` makes it exit 1 naming the file;
removing the probe returns to 0.

## Adopted later: axe-core + @axe-core/playwright 4.14.1 (MPL-2.0, 2026-12-22)

Dev-only zero-violations WCAG 2.0/2.1 A+AA gate
(`tests/visual/axe-a11y.spec.ts`, `npm run test:a11y`) on landing
(/en, /ar), templates, pricing, studio and the token guest
invitation, EN + AR at 390px plus landing dark. Status honest:
manual-local gate only — a local `.github/workflows/ci.yml` axe
step exists in the working tree but is unpushed and excluded from
the final push (workflow-permission limit), so axe is **not** a CI
gate and no CI claim is made. See CHANGELOG 2026-12-22 axe entry.

## Evaluated and not adopted (2026-12-17 round; axe row superseded above)

| Candidate | Licence | Verdict |
| --- | --- | --- |
| `@axe-core/playwright` 4.14.1 | MPL-2.0 | SUPERSEDED 2026-12-22: adopted as manual-local gate (see above); local ci.yml axe step unpushed/excluded from final push, not a CI gate, not claimed. |
| `pa11y` 10.0.0 | LGPL-3.0-only | Duplicates axe, pulls Puppeteer/Chromium of its own; copyleft for no gain. |
| `linkinator` 8.1.0 | MIT | Good tool, wrong moment: meaningful runs crawl a running server or the live site, so in CI it is either flaky (external links) or needs the same scratch-server wiring as axe. Revisit with that harness. |
| `depcheck` 1.4.7 | MIT | Strict subset of knip (dependencies only), effectively superseded. |
| `size-limit` 14.3.0 | MIT | `scripts/check-bundle-budget.mjs` + `bundle-budgets.json` already gate bundle size against our own budgets. |
| `@lhci/cli` 0.17.0 | Apache-2.0 | Already present via the Lighthouse CI GitHub Action; adding the CLI locally duplicates it. |
| `osv-scanner`, `gitleaks`, `trivy` | Apache-2.0 / MIT | Real value, but they are CI binaries, and this round may not touch `ci.yml`. CodeQL + Dependabot + GitHub secret scanning already cover part of this. Queue for a CI round, `gitleaks` first. |
| `semgrep` | LGPL-2.1 (CE) | Overlaps CodeQL for our JS/TS surface; heavier, copyleft. |
| `k6` | AGPL-3.0 (binary) | Already adopted in spirit: `scripts/k6/night-300.js` exists. Nothing to add. |
| `autocannon` 9.0.0 | MIT | Duplicates existing load/concurrency scripts; k6 is the better night-level model. |

Nothing adopted phones home, nothing is paid, and no product
behaviour changed: the only runtime-tree change is removing a
dependency nothing imported.
