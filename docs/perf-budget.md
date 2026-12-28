# Perf budget — first-load JS gate (GAP 3.7)

A mid-range phone on venue Wi-Fi is the real device for the guest
invitation and the door. This gate keeps the JavaScript those pages
must download and parse before they are interactive from quietly
growing, release over release.

## What is gated

`scripts/check-bundle-budget.mjs` reads the production build output
(`.next/app-build-manifest.json`), sums the **gzip** size of the
JS chunks for each money route **plus the root-layout entry
chunk** (downloaded on every page even though the per-page entry
omits it; async layout chunks such as the host assistant shell
are not first load on these routes and stay out — host pages
that load them list them in their own entry). This reproduces
the "First Load JS" column `next build` prints within ~1 kB.
The gate fails when a route is over its recorded budget in
`scripts/bundle-budgets.json`:

| Route | Baseline (2026-12-15) | Budget | Why it is gated |
|---|---|---|---|
| `/` | 130 kB | 145 kB | Landing — first impression, often on mobile data |
| `/invite/[token]` | 173 kB | 190 kB | The guest invitation — the product's front door |
| `/door` | 134 kB | 150 kB | Door team on the night, venue Wi-Fi, queue behind them |
| `/templates/sample/[key]` | 135 kB | 150 kB | Live sample a prospect opens before signing up |
| `/pricing` | 111 kB (2026-12-22) | 125 kB | The money page — founding amounts, lock-off honesty |
| `/studio` | 327 kB (2026-12-28) | 360 kB | Invitation studio — heaviest self-serve surface, gated REC-6E (was ungated) |
| `/events/[id]` | 393 kB (2026-12-28) | 435 kB | Organizer room — heaviest route overall, gated REC-6E (was ungated) |

CSS is measured and reported but not gated (Next reports it
separately too). A budgeted route missing from the build output —
e.g. renamed — fails loudly instead of being silently skipped.

## Running it

```sh
npm run build
npm run check:bundle
```

Exit 0 = within budget, 1 = over budget / route missing,
2 = no build output yet. `--json` for machine-readable output,
`--next-dir` / `--budgets` to point elsewhere (the test suite uses
these against fixture builds: `tests/bundle-budget.test.ts`).

CI runs the gate in the `build` job immediately after
`npm run build` (`.github/workflows/ci.yml`, step "Bundle budget
(first-load JS per route)").

## Budgets and headroom

`baselineKb` is the measured first-load JS when the budget was set;
`budgetKb` is baseline + roughly 10% headroom, rounded up. The
headroom absorbs ordinary churn (a small component, a copy change
that pulls a helper in) without a budget edit, while a real
regression — a heavy library landing in first load, the 3D scene
losing its lazy boundary — trips the gate.

## Raising a budget

Deliberately, never reflexively:

1. Run the gate and read which route grew and by how much.
2. First try to shrink: lazy-load (`next/dynamic`), move the code
   behind the tap that needs it, or drop the dependency.
3. If the growth is worth it, raise `budgetKb` (and refresh
   `baselineKb`) in `scripts/bundle-budgets.json` **in the same
   commit**, with the reason in the commit message. A budget raise
   with no stated reason is a review blocker.

## What this gate does not prove

- **Not real-device speed.** Gzip kilobytes are a proxy. Parse and
  execution time on a mid-range phone, venue Wi-Fi latency, and
  time-to-interactive are only proven by Shady's real-phone pass —
  that remains owed and is not replaced by this gate.
- **Not images or fonts.** Photo weight and font loading are
  separate budgets, not covered here.
- **Not lazy chunks.** Code loaded after first paint (the 3D hall
  twin on explicit tap) is intentionally outside first load; if it
  ever leaks into first load, this gate is what catches it.
- **Not server time.** API latency and polling cost are covered by
  the load/concurrency proofs, not this script.

## Invitation HTML + door throughput (perf slice 2026-12-19)

Root cause of the invitation page's ~25 rps (load proof
2026-12-18): the root layout serialised the FULL active
dictionary into every page's RSC payload — measured 210,460 B of
the invitation HTML's 236,302 B (EN; AR 298,068 B), while the
preview API payload is 1,384 B. The active dict now loads as a
cacheable static chunk (`loadDict`, `use()`d by
LanguageProvider): fetched once, kept across pages, never
re-serialised per guest. Invite metadata/page reads are also
deduped per request (`src/app/invite/invite-data.ts`, React
`cache()` — one request only, nothing shared across guests).

Isolated before/after, same method as the 2026-12-18 proof
(Node fetch, same VM, throwaway SQLite, 900 synthetic guests,
confirmation-only event; absolute numbers are a floor):

| Scenario | Before | After |
|---|---|---|
| Invite HTML bytes EN / AR | 236,302 / 298,068 | 24,851 / 25,577 |
| Invite HTML conc=25 | 30.3 rps, p50 807 ms | 74.6 rps, p50 272 ms |
| Invite HTML AR conc=25 | 26.2 rps, p50 959 ms | 75.1 rps, p50 325 ms |
| Preview API conc=25 | 259 rps | 218 rps (noise band) |
| Door anon burst 90 | 60x200 + 30x429 | 60x200 + 30x429 (unchanged) |
| Door credentialed burst 150 | 150x429 | 150x200 |

First-load JS is unchanged (invite 187 kB printed, bundle gate
187.5/190): the dict chunk is async and cacheable, so a first
visit pays similar total bytes once; every later page and every
server render stops paying them. Remaining HTML cost (~75 rps
local) is SSR render itself — named, not hidden.

Door cap verdict: 60/min per event+IP is an ABUSE guard, not a
product limit — entry codes carry ~29.7 bits, so anonymous
guessing stays at 60/min per event, 120/min global. A verified
256-bit door credential is a different trust class and now earns
300/min per event, 600/min global (`checkinDoor` /
`checkinDoorGlobal`, fail-closed), sized for a multi-lane
large-event door behind one venue NAT. Absent/wrong/cross-event
credentials never raise anything and are indistinguishable from
anonymous; PIN-failure budgets, offline sync batches
(60 batches/min x up to 200 entries, credential per entry),
idempotency and tenant isolation are unchanged. The door client
now sends its stored credential on the single-scan route.
