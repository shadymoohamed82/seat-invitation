# PostgreSQL race proof — what is proven where (REC-3E, 2026-12-28)

Base `f88705227cc2` (CI #521 success). SQLite serialises writers and
pg-mem does not enforce `FOR UPDATE`, so neither proves booking
races; only real Postgres does. This note is the honest map.

## CI jobs (`.github/workflows/ci.yml`, push/PR/dispatch unless noted)

| Job | Store | What it proves |
| --- | --- | --- |
| `test` | SQLite (temp file per test file) | Unit/integration behaviour, incl. gate honesty pins. Never race proof. |
| `concurrency` | SQLite scratch file | `scripts/concurrency-test.ts`: 24 processes hold+confirm ONE seat, exactly 1 winner / 1 booking. Refuses `DATABASE_URL` (scratch-only). SQLite proof only. |
| `pg-race` | Postgres 16, verified TLS, `PG_RACE_REQUIRED=1` | `npm run test:pg-race` = booking races + door races below. Gate (`scripts/pg-race-gate.ts`) refuses any non-localhost or query-string `DATABASE_URL`; unset + required = hard failure, never a green skip. |
| `screens` (schedule/dispatch) | SQLite scratch | Browser journeys. Not load or race proof. |
| `lighthouse` | SQLite scratch | Lab page metrics. Explicitly not load proof. |

## Invariant → proof matrix

| Invariant | Postgres proof | Where |
| --- | --- | --- |
| Party size: one guest, 10 workers, different seats → 1 hold | CI pg-race | `pg-race-booking.ts` `party` |
| Hold vs decline → DECLINED, 0 seats/bookings (20 rounds) | CI pg-race | `hold-decline` |
| Confirm vs decline, incl. host-assigned VIP seat (15 + 30 rounds) | CI pg-race | `confirm-decline`, `confirm-decline-vip` |
| Double confirm → CONFIRMED, exactly 1 booking (10 rounds) | CI pg-race | `double-confirm` |
| Seat change vs decline / double change (25 + 15 rounds) | CI pg-race | `change-decline`, `double-change` |
| Swap vs decline (25 rounds) | CI pg-race | `swap-decline` |
| Host assign vs decline (20 rounds) | CI pg-race | `assign-decline` |
| Door: concurrent check-in, walk-in capacity, admit/decline first decision, general-link seat cap | CI pg-race | `pg-race-door.ts` (4 scenarios) |
| **Same seat: 16 guests hold → exactly 1; 16 hold+confirm → exactly 1 CONFIRMED / 1 booking** | **Local scratch Postgres (REC-3E); CI wiring reported, not yet in workflow** | `tests/pg-race-seat-races.test.ts` |
| **Expiry: lapsed hold confirm races re-hold+confirm → dead hold never confirms, ≤1 booking, no job dependence** | **Local scratch (REC-3E)** | `expiry-race` (15 rounds) |
| **Tenant: 8 foreign-event guests race the legitimate holder → all lose, no trace** | **Local scratch (REC-3E)** | `tenant-race` (5 rounds) |
| **Swap vs swap (both directions) → no deadlock, both CONFIRMED, bookings agree** | **Local scratch (REC-3E)** | `swap-swap` (15 rounds) |

The four REC-3E scenarios skip loudly without
`PG_RACE_DATABASE_URL` (a skip is not a pass) and refuse remote
hosts via the same gate. To make them CI proof, the `pg-race` job
needs one added step after `npm run test:pg-race`:

```yaml
- name: Seat races (same-seat, expiry, tenant, swap-swap)
  env:
    PG_RACE_DATABASE_URL: ${{ env.DATABASE_URL }}
  run: npx vitest run tests/pg-race-seat-races.test.ts
```

(Workflow edits are outside the REC-3E slice; reported for the
owner. Until that lands, same-seat/expiry/tenant/swap-swap are
local-scratch-proven, not CI-proven — do not claim otherwise.)

Coverage pins in `tests/recovery3e-pg-race-coverage.test.ts` fail
if a scenario is removed from a registry, if `test:pg-race` stops
running either script, or if the concurrency job's SQLite-only
contract changes.

## The 300-guest scenario — honest state

`scripts/k6/night-300.js` exists: 300 guests confirming
(hold → confirm) at 60/min, then 300 door check-ins at 30/min,
with read polling; thresholds p95 < 500 ms, errors < 1%.
`scripts/k6/layout-300.json` is its 30×10 hall.

- **No CI job runs k6** (pinned by the coverage test). It is a
  manual, scratch-only run against a local production build.
- Its shape is a 300-guest **night at event arrival rates**, not
  300 concurrent requests. Never cite it — or the small race
  tests above — as "300 concurrent" proof.
- Real-event opening-storm proof remains board R7, unproven;
  lab numbers (~225 req/s class) are not event proof.
