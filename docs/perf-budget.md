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

CI runs the gate in the `test` job immediately after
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
