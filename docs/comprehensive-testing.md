# Comprehensive real testing — pre-marketing gate plan

Base: `25f6181` (head given in the quality-proof brief; CI #343
**red** at that head — auth status route type breaking
build+lighthouse, ux halls `<main` pin, agentic-mcp length; a
sibling slice owns those fixes). Entry criteria below are
therefore **not met today**: no local green run in this doc
overrides a red final-head CI. Plan first written at `8a16536` /
CI #302; each executed record keeps its own dated base. This is the
ordered plan that must pass **before marketing the platform**: real
persona journeys, concurrency, backup/restore, load, Lighthouse,
the screens matrix, and flag-on readiness — each with its exact
command, what green proves, and what it does not. The plan is also
code: `scripts/premarketing/plan.ts` holds the gates as data and

```bash
npx tsx scripts/premarketing-check.ts        # runbook + plan-rot check
npx tsx scripts/premarketing-check.ts --json
```

fails (exit 1) if any evidence file below is renamed/deleted, the
screens matrix loses a cell or the verify-screens harness cannot
produce a matrix screen (EN or AR), a gate command references a
missing file, or a Lighthouse error gate is weakened (label or
minScore floor: accessibility ≥0.90, best-practices ≥0.85). It
runs no gate itself and touches nothing.

**Constants, every gate:** scratch-only writes (temp DB / loopback /
scripts that refuse `DATABASE_URL` or non-loopback targets in
code), no test data on live, no automatic sending, no flag flips,
`CRON_SECRET` untouched, EN/AR purity, free tiers only. A gate run
against production is a failed gate however green it looks.

## Entry criteria

- Final head pushed, CI green on that head (typecheck, test,
  concurrency, build+bundle, backup, pg-race, openapi, lighthouse
  jobs), live `/api/health` ok on the same commit.
- `npx tsx scripts/premarketing-check.ts` PASS on that head.
- Demo stable and clean (sample data badged as sample; no leftover
  test events/guests on live).

## Test inventory — what runs where, and what is unproven

Source of truth in code: `scripts/test-inventory.ts`, enforced by
`tests/test-inventory-gate.test.ts` (inside `npm test`) and by
`scripts/premarketing-check.ts`. The gate fails when a CI
job/command is removed, a package script or `scripts/` file is
added unclassified, a new skipped/todo/only test is parked (the
one named allowance is T-SH.14 in `tests/ai/shell-scope.test.ts`,
client state with no server surface), a documented command does
not exist, or docs claim visual baselines/coverage the tree does
not have. Status words are exact: **proven** = runnable and in CI
on push/PR; **partial** = runnable but weekly/manual/local/
emulator/warn-level; **unproven** = no runnable proof today.
Thousands of green tests are not product readiness, and there is
no coverage measurement at all (`coverage` below) — test count is
not coverage.

CI shape today (`.github/workflows/ci.yml`, no
`continue-on-error` anywhere): push/PR jobs `typecheck`, `test`,
`concurrency`, `build` (+bundle), `backup`, `pg-race`, `openapi`,
`lighthouse`; `screens` is weekly (Sun 03:00 UTC) +
`workflow_dispatch` only, by explicit decision. Wiring any manual
check below into CI needs the browser upload of `ci.yml` (the
GitHub App lacks Workflows permission) — named, not assumed.

| Entry | Where | Status | Command / step |
|---|---|---|---|
| `typecheck` | ci-push-pr | proven | npx tsc --noEmit |
| `unit-suite` | ci-push-pr | proven | npm test |
| `concurrency-sqlite` | ci-push-pr | proven | npm run test:concurrency |
| `build-bundle` | ci-push-pr | proven | npm run build && npm run check:bundle |
| `backup-smoke-drill` | ci-push-pr | proven | npm run db:backup-drill |
| `pg-race` | ci-push-pr | proven | npm run test:pg-race |
| `openapi-contract` | ci-push-pr | proven | npm run openapi:generate (CI openapi job: freshness, redocly lint/bundle, secret scan, oasdiff) |
| `lighthouse` | ci-push-pr | partial | CI lighthouse job (.lighthouserc.json, scratch build, desktop preset, 1 run/URL) |
| `screens-matrix` | ci-weekly-manual | partial | npm run verify:screens -- --guest && DARK=1 npm run verify:screens -- --guest (scratch server) |
| `visual-baselines` | manual-local | partial | BASE_URL=http://localhost:3100 npx playwright test (scratch server, demo seeded) |
| `axe-a11y` | manual-local | partial | npm run test:a11y (scratch server; a local ci.yml axe step exists unpushed and is excluded from the final push — workflow permission — so axe is not a CI gate and no CI claim is made) |
| `persona-journeys` | ci-push-pr | proven | npx vitest run tests/journey-full-flows.test.ts tests/market-journey.test.ts tests/self-serve-journey.test.ts tests/stranger-alone-journey.test.ts |
| `template-snapshot-golden` | ci-push-pr | proven | npx vitest run tests/template-snapshot-golden.test.ts |
| `design-checks` | ci-push-pr | partial | npx vitest run tests/design-tokens.test.ts tests/design-token-contrast.test.ts tests/language-purity.test.ts |
| `load-preview-p95` | manual-local | partial | npx tsx scripts/load-preview-p95.ts (scratch loopback server) |
| `load-booking-path` | manual-local | partial | npm run load:test (scratch loopback server) |
| `load-k6-night-300` | manual-local | unproven | k6 run --env BASE_URL=http://localhost:3000 scripts/k6/night-300.js |
| `load-poll-pg` | manual-local | partial | npm run load:poll && npm run load:pg |
| `backup-scale-10k` | manual-local | partial | npm run db:backup-drill -- --guests=10000 && npm run db:pg-backup-drill -- --guests=10000 |
| `backup-cadence-offsite` | external-manual | unproven | npm run db:backup-check -- backups/<file>.json [--max-age-hours=168] (operator-held file) |
| `neon-pitr-drill` | external-manual | unproven | Scratch Neon project instant-restore, timed (console/CLI, Shady's account) |
| `alerting-sentry-uptime` | external-manual | unproven | docs/observability-setup.md (Sentry DSN in Vercel + uptime monitor on /api/health) |
| `flag-on-readiness` | manual-local | partial | npm run flag-on:readiness -- --check |
| `journey-measurement` | manual-local | partial | node scripts/journey-measure.mjs (plan-only; BASE_URL=<scratch> for the read-only browser walk; scoring pinned in npm test) |
| `state-grammar-screens` | manual-local | partial | node scripts/lane-e-state-screens.mjs (shared CSS layers only; local safeguard shots, not product screens) |
| `premarketing-plan-check` | manual-local | partial | npx tsx scripts/premarketing-check.ts |
| `floating-promises` | manual-local | partial | npm run check:floating-promises |
| `deadcode-knip` | manual-local | partial | npm run check:deadcode |
| `feature-boundaries` | ci-push-pr | proven | npx vitest run tests/feature-boundaries.test.ts |
| `coverage` | documented-only | unproven | none — no coverage tool, config or threshold exists in the repo |
| `real-phone` | external-manual | unproven | Shady's phone: demo + wedding invitation + door camera scan + 3D, EN/AR, venue-like Wi-Fi |
| `live-health-demo` | external-manual | partial | GET /api/health on the deployed head + demo walk (sample badged, resets daily) |

Reading the unproven rows plainly: `visual-baselines` is
partial, not unproven — its 48 baselines are committed and a run
diffs, but it is manual-local, never in CI, and the landing/
gallery changed since generation, so the next diff run must
eyeball and deliberately regenerate changed screens;
`load-k6-night-300` has no current run (k6 not installed
here, not in CI — preview/booking smoke numbers do not
substitute); `backup-cadence-offsite` and `neon-pitr-drill` are
operator/console acts with no recorded evidence;
`alerting-sentry-uptime` hooks are OFF until Shady's console
setup (deferred by him); `real-phone` is Shady's eyes/phone, the
design PASS. None of these is implied green by any table below.

## Gate 1 — Persona journeys (organizer / guest / door)

```bash
npx vitest run tests/journey-full-flows.test.ts tests/market-journey.test.ts \
  tests/self-serve-journey.test.ts tests/stranger-alone-journey.test.ts
```

Covers, through real route handlers on a scratch DB, flags OFF:
flagship organizer (register → create with hall/meals/private
links/QR → guests → settings + section editor) → guest (seal
payload → hold → RSVP + meal → change booking → entry card) → door
(credential + PIN → QR scan → duplicate scan shows entry time, no
double entry → walk-in → offline outbox sync → attendance counts);
confirmation-only wedding (one general link, no hall/meals/QR,
approval waiting → host approves → simple confirmation); hall
view + 3D with no QR; returning organizer a month later (duplicate,
guests as names only, late reply refused calmly). Door offline
depth: `tests/door-offline-df78.test.ts`.

**Not proven by green:** real-phone camera scan, real guest on a
slow connection, Shady's eyes on the invitation. Those stay named
manual passes (exit criteria), never implied by this gate.

## Gate 2 — Concurrency

```bash
npm run test:concurrency   # 24 processes, one seat, exactly one winner
npm run test:pg-race       # real-Postgres booking + door races (CI scratch PG)
```

SQLite serialises writers and pg-mem does not enforce
`FOR UPDATE`, so the Postgres job is the door/booking race proof
(concurrent check-in of one guest, walk-in capacity,
admit/decline first decision, general-link seat cap). The gate in
`scripts/pg-race-gate.ts` refuses any non-localhost
`DATABASE_URL`; `PG_RACE_REQUIRED=1` makes a missing database a
hard failure, never a green skip.

## Gate 3 — Backup / restore drill

```bash
npm run db:backup-drill                    # demo scale
npm run db:backup-drill -- --guests=10000  # stated scale
npm run db:backup-check -- backups/<file>.json [--max-age-hours=168]
```

Checklist (detail + measured numbers: `docs/backup-drill.md`):

- [ ] Drill PASS at demo scale **and** `--guests=10000`
      (counts + SHA-256 checksum verified after restore).
- [ ] Drill refuses with `DATABASE_URL` set (scratch-only by
      construction) — verified, not assumed.
- [ ] A real backup file exists in operator-held private storage
      (never repo, never public link) and `db:backup-check`
      reports it inside the RPO budget (default 168 h).
- [ ] Restore target discipline rehearsed: restore into an EMPTY
      scratch DB first, verify, then cut over; `--force` is a
      deliberate operator act only.
- [ ] Cadence owned: before every schema-changing deploy, weekly
      once paying events exist; the 1 free Neon manual snapshot
      taken before schema migrations.
- [ ] Honest limits stated wherever RTO/RPO is quoted: file-backup
      RPO = age of last file; Neon PITR (6 h free window) is
      **not drilled** — no PITR claim to customers until a scratch
      Neon restore is timed. Budget under an hour operator time.

## Gate 4 — Load p95 preview, then real load (scratch only)

```bash
npm run build
DATABASE_PATH=$TMPDIR/scratch.db npm run start   # terminal 1, :3000
npx tsx scripts/load-preview-p95.ts              # read-only GET p50/p95/p99
npm run load:test                                # booking path hold -> confirm
k6 run --env BASE_URL=http://localhost:3000 scripts/k6/night-300.js
```

Order matters: the preview (public surfaces `/`, `/templates`,
`/templates/sample/wedding`, `/api/health`; `PREVIEW_SAMPLES`,
`PREVIEW_P95_BUDGET_MS`, default 20 / 1000 ms) is a smoke signal
that the scratch build is healthy enough to load. The binding
numbers are `load:test` (booking path, rate-limit-aware) and k6
night-300 (300 guests confirming at 60/min + 300 door check-ins at
30/min + read poll; thresholds p95 < 500 ms, errors < 1%, checks
> 99% — never loosen a threshold to green a red run). Every load
entry point is loopback-guarded in code
(`scripts/load-target-guard.ts`, no override env var): never
against the live site or live Neon. Record the machine, sample
counts and rates beside any quoted p95 — a number without its
conditions is not evidence. Connection-budget reasoning:
`docs/connection-budget.md`.

## Gate 5 — Lighthouse baseline

CI `lighthouse` job on every push/PR against a scratch production
build (`.lighthouserc.json`: landing, templates, wedding sample;
desktop preset). Accessibility (≥0.90) and best-practices (≥0.85)
are **error** gates; performance (≥0.75) and SEO (≥0.85) warn
until a stable baseline exists, then tighten — tightening is a
recorded decision with the baseline numbers, not a drive-by edit.
Reports upload as artifacts; keep the artifact link/numbers with
the release record. **Lighthouse is not load proof** (one lab page
load); never quote a score as capacity evidence
(`docs/lighthouse.md`).

## Gate 6 — Screens matrix EN/AR × 390/1280 × light/dark

Contract: 9 screens (landing, templates, wedding sample, home,
new-event, dashboard, settings, invite, door) × EN/AR × 390/1280
× light/dark = **72 cells**, generated by `screensMatrix()` in
`scripts/premarketing/plan.ts` (shot names like
`invite-ar-390-dark`). Run on a scratch server:

```bash
DATABASE_PATH=$TMPDIR/scratch.db npm run start   # terminal 1
npm run verify:screens -- --guest                # light pass + guest walk
DARK=1 npm run verify:screens -- --guest         # dark pass
```

`verify:screens` screenshots at 390/1280, checks hall-map geometry
in the browser (no overlapping/off-map tables), serif-digit and
language-flip (dir ltr↔rtl) checks, and walks the guest flow.
`--guest` **writes** — scratch DB only, never demo/prod. Weekly +
manual in CI (slow/flaky by design, off the PR gate); before
marketing, run it manually on the release head and eyeball the
matrix: a missing cell is an unrun cell, not a pass. Per cell,
judge: one clear next step, persona world unmixed, calm premium
look, AR fully Arabic RTL / EN fully English, guest/door never see
price/lock/registration. Visual specs: `tests/visual/`
(Playwright, not vitest).

## Gate 7 — Flag-on readiness (flags stay OFF until their gate)

```bash
npm run flag-on:readiness            # read-only report
npm run flag-on:readiness -- --check # exit 1 while no gate is ready
```

Run it where the database is migrated (the live env read-only, or
a migrated scratch DB) — against an unmigrated scratch file it
refuses with a migrate-first message, which is correct behaviour,
not a readiness verdict. All staged flags (`ACCESS_LOCK_MODE`, `AUTH_BETTER_ENABLED`,
`TEAM_WORKSPACES`, `ORGANIZER_ACCOUNT_AUTHORITY`,
`LINK_LIFETIME_MODE`) ship OFF; this plan flips nothing. The
ordered flip sequence, Shady's console actions, stop conditions
and rollback (= flag off, instant and blameless) live in
`docs/flag-on-final-checklist.md` + `docs/flag-on-readiness.md`.
Marketing does **not** require any flag on: the shipped product is
the flags-OFF product, and gates 1–6 prove that product. A flag
flips only as its own step, after its named operating requirements
(provider setup, backfill reconciliation, ≥2 operator passkeys
with a verified ceremony, shadow-log review), with guest invite +
door live-verified EN+AR at every stage.

## Exit criteria (all, with evidence recorded per gate)

- [ ] Gates 1–7 run on the release head; command, date, head, and
      result (numbers, not adjectives) recorded for each.
- [ ] Full suite + final-head CI green + live health ok on the
      same commit; docs match live + repo reality.
- [ ] Screens matrix eyeballed (72 cells or named missing cells
      with owners); Shady's phone pass on demo + wedding
      invitation done — his eyes are the design PASS, tests are not.
- [ ] Backup file fresh inside RPO budget; restore drill PASS at
      stated scale; RTO/RPO quoted only with the honest limits.
- [ ] Load numbers recorded with conditions; no threshold loosened.
- [ ] NOT-done list written down (e.g. Neon PITR drill, real-phone
      door scan under venue Wi-Fi, flag flips) — named, owned,
      scheduled or explicitly deferred. Nothing half-done rides
      unnamed into marketing.

## What this plan deliberately does not do

No production load, no destructive restore, no flag flips, no
automatic sending, no paid services, no new dependency. k6 is the
free OSS CLI run locally; Grafana Cloud is not used. Anything
needing Shady (provider consoles, domain, passkeys, pricing) stays
a named decision for him, one at a time — never a silent default.

## Executed record — agentic7 slice C (2026-12-17, base `16e0653` / CI #317, local scratch only)

Run locally on a scratch SQLite DB + loopback production build;
nothing touched live, no flag flipped, nothing sent.

| Gate | Result (numbers) |
|---|---|
| Plan check | PASS — 72 matrix cells, lighthouse error gates intact |
| Journeys | PASS — 7 files / 54 tests (full-flows, market, self-serve, stranger-alone, door-offline, journey-concurrency, plan) |
| Concurrency (SQLite) | PASS — 24 processes, 1 winner, 23 losers, 1 booking |
| Backup drill | PASS demo (49 tables, 137 rows, total 2724 ms) and `--guests=10000` (10137 rows, 9.2 MB, total 4677 ms), checksum verified, 0 mismatches; refuses with `DATABASE_URL` set |
| Load preview | PASS smoke — 20 samples/path, p95 `/` 179 ms, `/templates` 75 ms, wedding sample 65 ms, health 5 ms (budget 1000 ms) |
| Load booking path | PASS after fix — 10 users hold→confirm, 10 ok / 0 failed, p95 53 ms, scratch event deleted |
| Flag-on readiness | Report only, flips nothing: shadow stages READY, auth/team/account-authority NOT READY (named blockers), flags stay OFF |
| Screens matrix light | **FAIL (27 checks)** — all 36 light cells produced (9 screens × EN/AR × 390/1280, 60 PNGs incl. guest walk), but checks failed; see below |
| Typecheck + build | PASS (`tsc --noEmit`, `next build`) |

Defects found by executing (fixed in tests/scripts/docs scope):
concurrency test inherited `DATABASE_URL` (wins over scratch
`DATABASE_PATH` → would seed live); verify-screens / verify-v25
wrote to any `BASE_URL` with no loopback guard; legacy
verify-v251* defaulted to the live site creating probe events
(now explicit `ALLOW_LIVE_PROBE=1`); AR cookie domain hardcoded
`localhost` (silently EN on 127.0.0.1); screens harness could not
produce landing/templates/wedding-sample/home/invite-1280 cells
the 72-cell contract claims; load-test confirmed with meal
`"Meat"` the event does not offer (all 400s — now uses the
event's first meal option and prints the first failure body).

Screens failures needing src owners (not fixed here, gate stays
red until they are): serif digits on landing/templates (`30`,
Cormorant) and dashboard countdown (`85 days`, Cormorant/Amiri)
EN+AR both widths; wedding-sample CSP nonce refusing its own
chunks; `/home` calling `/api/auth/better/status` → 404 while the
flag is off; dashboard/guests/settings `host-exchange` 400 then
429 under the harness; guest walk returning from 3D loses the
"See my table in 3D" confirm affordance (0 found).

ci318-b fixes three of those (src, flags still OFF): the sample
ceremonies load client-only (`ssr: false`) so next/dynamic emits
no nonce-less script preload for the CSP to refuse; the social
sign-in buttons receive the server-read flag and never probe the
status endpoint while it is off (the route still 404s direct
probes); the host-secret exchange is never attempted for the
demo event (400 by design) and a refused exchange is not retried
within the page load, so the 5/min authEvent budget is no longer
burned by the client itself — rate limits unchanged. The screens
gate itself still needs its rerun; serif digits and the 3D-return
affordance remain open with their owners. Those ci318-b fixes are
in base `36d19ca` / CI #319; the screens gate rerun is still owed
and is not claimed green here.

NOT run (honest list): screens dark pass (36 cells — light gate
already red; rerun both after src fixes), pg-race (needs scratch
Postgres; CI job is the proof), k6 night-300 (k6 not installed
locally; load:test + preview are smoke, not capacity), Lighthouse
(CI job), visual Playwright baselines, Neon PITR drill, real-phone
camera/door scan, Shady's eyes/phone pass. None of these is
implied green by the table above.

## Executed record — quality-proof slice (2026-12-17, base `25f6181`, local scratch only)

Inventory first, then execution. Machine shared with sibling
slices (load average ~5 on ~1.5 CPU), so timings are
order-of-magnitude under load, recorded with that condition.
Nothing touched live, no flag flipped, nothing sent, scratch
SQLite + loopback only.

| Check | Result (numbers) |
|---|---|
| Test inventory gate | PASS — 30 entries incl. `load-wellarch-failure` (manual-local, partial; scratch numbers only), 9 CI jobs verified, every package script + `scripts/` file classified, 1 named skip, 0 visual baselines; negative control fails loudly |
| Plan check | PASS — 72 matrix cells, Lighthouse error gates intact, unproven list printed |
| Journeys + golden + design + comprehensive + inventory | PASS — 11 files / 246 tests |
| Template snapshot golden | Was FAIL (1/3): seated golden stale — long tables now carry derived `hPct: 42`; adjudicated intended geometry contract, golden updated pinning the exact value, now 3/3. Seating-off golden still has no `hPct` — named asymmetry for the templates owner |
| Concurrency (SQLite) | PASS — 24 attempts, 1 winner, 23 losers, 1 booking |
| Backup drill | PASS demo (53 tables, 137 rows, total 7,794 ms) and `--guests=10000` (10,137 rows, 9.2 MB, total 16,477 ms), checksum verified, 0 mismatches |
| Backup check | PASS — scratch backup file 53 tables / 157 rows, RPO 0.0 h vs 168 h budget, FRESH. Proves the checker, not a cadence or an off-site copy |
| PG backup drill | PASS in pg-mem emulator mode (53 tables, 137 rows) — emulator timings, **not** a Postgres/Neon RTO |
| Floating promises | PASS — none in `src/` + `scripts/` (manual only; not in CI) |
| Deadcode (knip) | NOT RUN — knip binary absent from this tree's `node_modules`; config pin test passed inside the targeted set. Not in CI either way |
| Flag-on readiness | Report only, flips nothing: shadow stages READY, auth/team/account-authority NOT READY (named blockers), flags stay OFF |
| Feature boundaries / bundle-budget / lighthouse-maps / deadcode-config tests | PASS — 4 files / 51 tests (pins, not a Lighthouse run) |
| Production build | **FAIL at base head** — compiled, then type error in `src/app/api/auth/better/status/route.ts` GET export (`NextRequest \| undefined`); sibling CI #343 slice owns it, untouched here. No production server, so no prod load/screens/Lighthouse numbers from this slice |
| Load preview smoke | **FAIL, conditions named** — dev server (not prod build) on shared ~1.5 CPU under sibling load, 20 samples/path, 0 errors: p95 `/` 8,281 ms, `/templates` 3,078 ms, wedding sample 1,000 ms, health 398 ms vs 1,000 ms budget. Budget not loosened; this is a dev+contention number, not a product p95 verdict either way — rerun on the fixed prod build |
| Screens subset | PASS 8/8 cells — landing only, EN/AR x 390/1280 x light/dark, Chromium emulator against scratch dev server: HTTP 200, correct `dir`/`lang` per cell, 0 page errors, screenshots produced. 8 of 72 cells, one screen, dev server: the full matrix on a prod build is still owed |

Defects found by inventorying (fixed in scripts/docs/tests
scope): docs pinned to a stale head/CI (`36d19ca`/CI #319) while
the brief head is CI #343 red; visual-baseline README claimed 48
baselines that are not in the tree (first run writes, not
diffs); no gate stopped a CI job, package script, `scripts/`
file or skipped test from silently dropping out of the map;
template golden stale against the derived-`hPct` contract.

Still NOT proven after this slice (unchanged, owned above):
k6 night-300, committed visual baselines, backup
cadence/off-site, Neon PITR drill, Sentry/uptime alerting,
coverage, real-phone pass, pg-race locally (CI scratch PG is the
proof), Lighthouse performance/SEO baseline tightening, and
final-head CI green + live health (entry criteria — CI #343 red
at the base head, sibling-owned).
