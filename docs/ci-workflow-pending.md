# Pending ci.yml changes — exact diff, blocked on workflow permission

Status at base `da2fd4d` (REC-6 Lane D, 2026-12-28): **none of the
changes below are in `.github/workflows/ci.yml`.** Agents cannot
push workflow files (the GitHub App lacks the Workflows permission,
403 — see the header of `ci.yml` itself). They land only by browser
upload / edit in the GitHub web UI, or a workflow-scoped credential.
Until then: the weekly screens job keeps failing at its seed step,
the lighthouse job can pass against an unseeded database, and axe
is manual-local only, **not a CI gate** (board R15). Do not claim
otherwise in any status doc; `tests/recovery6-d-monitoring-honesty.test.ts`
pins `docs/STATUS.md` to what `ci.yml` actually contains.

## 1. Screens job: scratch pepper so seeding stops failing closed

Root cause: since migration 052, guest-token derivation fails
closed without `GUEST_TOKEN_PEPPER` (≥32 chars), and the screens
job sets none — scheduled run 52090184075 (2026-12-27) failed at
"Seed the scratch database". The job's database is a throwaway
SQLite file on the runner, so a clearly-labelled scratch pepper is
safe; it must never be the production pepper.

In the `screens` job `env:` block add:

```yaml
      # Scratch-only pepper: migration 052 fails closed without one.
      # The DB is a throwaway runner file; never a production value.
      GUEST_TOKEN_PEPPER: ci-scratch-only-pepper-not-a-secret-0001
```

## 2. Lighthouse job: same pepper, and stop masking seed failure

The lighthouse job seeds with `npm run db:seed-demo > seed.log 2>&1 || true`,
so a failed seed (today: the same missing pepper) is silently
swallowed and Lighthouse measures an unseeded site — a gate that
can pass on the wrong thing. Add the same scratch
`GUEST_TOKEN_PEPPER` to the lighthouse job `env:` (it currently has
no job-level `env:`; `DATABASE_PATH` is set via `$GITHUB_ENV`), and
remove the mask:

```yaml
      - name: Start the production server (scratch DB)
        run: |
          rm -f "$DATABASE_PATH"
          npm run db:seed-demo > seed.log 2>&1
```

## 3. Axe step (R15): zero-violations gate beside verify:screens

`npm run test:a11y` (tests/visual/axe-a11y.spec.ts) needs exactly
what the screens job already provides after "Start the production
server": scratch server at `BASE_URL`, demo seeded, Chromium
installed (`CHROME_PATH` exported; playwright.config.ts resolves
it). Global setup creates/deletes its baseline event+guest on the
scratch DB. Add after the `verify:screens` step:

```yaml
      - name: Axe accessibility gate (WCAG A/AA, EN+AR 390px)
        run: npm run test:a11y
```

Placement consequence, stated plainly: the screens job runs on
schedule + `workflow_dispatch` only (deliberate PR-gating decision
in `ci.yml`), so this step makes axe a weekly/manual gate, **not**
a per-push/PR gate. Making axe gate every PR is a separate
decision (own job: build + scratch server + Chromium on every
push) for the coordinator/Shady — not smuggled in here. In the same
push that lands the step, flip `test:a11y` from `"manual"` to
`"ci"` in `scripts/test-inventory.ts` and update the `axe-a11y`
inventory note + `docs/STATUS.md` (the inventory gate test fails
loudly if the classification and the workflow disagree).

## 4. Also unwired, same blocker (named, not silently absent)

- `npm run check:floating-promises` — manual-local, clean when run;
  a new floating promise does not fail a push today
  (`scripts/test-inventory.ts`: `floating-promises`, partial).
  Wiring = one step in the `typecheck` job after `npm ci`.
- `npm run check:deadcode` (knip) — config pinned inside
  `npm test`; the knip run itself is not in CI
  (`deadcode-knip`, partial).

## Proof required when this lands

Fail-first: a seeded axe violation (the spec's own seeded test
proves detection locally) must go red in CI, then green on the
clean tree; final-head CI literal Success read from the run page;
screens job green on a `workflow_dispatch` run (seed step passes);
lighthouse seed step unmasked and passing. Until that proof
exists, axe/screens/lighthouse claims stay exactly as
`docs/STATUS.md` states them.
