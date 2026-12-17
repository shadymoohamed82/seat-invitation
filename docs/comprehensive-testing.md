# Comprehensive real testing — pre-marketing gate plan

Base: `36d19ca` (CI #319 green, head given in brief; plan first written at `8a16536` / CI #302; executed record below keeps its own dated base). This is the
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
