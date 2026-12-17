# Well-Architected review — synthesis (placeholder, slice C filled)

Status: **placeholder for the final synthesis.** Slice C (load +
failure testing) is measured and written below. The other slices
fill their sections in the same shape — claim, evidence, honest
limit — and the verdict section is written last, from all of them
together. Nothing here flips a flag, loosens a threshold, or
quotes a local number as a production number.

| Slice | Scope | Status |
| --- | --- | --- |
| A | _TBD by slice A_ | placeholder |
| B | _TBD by slice B_ | placeholder |
| C | Load / failure testing numbers (this document, below) | measured 2026-12-17 |
| D | _TBD by slice D_ | placeholder |
| Final | Synthesis verdict across slices | after A–D land |

---

## Slice C — load / failure testing

Harness: `scripts/wellarch-load-failure.ts`
(`npx tsx scripts/wellarch-load-failure.ts [--json]`,
`WELLARCH_GUESTS` / `WELLARCH_OPS` to scale). Pins:
`tests/wellarch-c-load-failure.test.ts` (10 tests). It drives the
**real service layer** — invite-version poll, hold→confirm
booking, door check-in / batch sync — against a throwaway SQLite
file in the OS temp dir, injects DB delay/failure through a
wrapper around the real `DbAdapter`, and stubs an external
dependency on a loopback ephemeral port.

Safety is code, not comments: the harness refuses to start if
`DATABASE_URL` is set (proven: exit 1 before any connection), and
a configured `DATABASE_PATH` must be scratch-named under the temp
dir. The only socket opened is the loopback stub. No production,
preview, or remote target exists in this harness; the
production-shaped tools remain `load:poll`, `load:pg`, and the
read-only `load-preview-p95` (docs/connection-budget.md).

### Honest scope — read before quoting

- Stack measured: in-process service layer, scratch SQLite
  (single-writer, synchronous driver), Node v24.22.1, shared-CPU
  machine (1.5 CPU) with other work running. **Absolute latencies
  do not transfer to Vercel + Neon** — there is no network hop, no
  serverless instance, no pooler here.
- What transfers: correctness invariants under concurrency,
  replay, and failure; the *shape* of saturation (throughput
  plateaus, latency queues); relative path costs.
- Run-to-run variance on this contended box was ~2× on
  throughput. Ranges below span three runs (300-guest default
  twice, 1000 guests once); treat any single run as ±that much.

### A. Concurrent users

Invite-version poll (the 3 s night read, 300 guests, 400 ops per
level, warmup discarded):

| Concurrency | Throughput | p50 | p95 | Errors |
| --- | --- | --- | --- | --- |
| 1 | ~575–1,030 ops/s | 0 ms | 1–2 ms | 0 |
| 5 | ~740–1,610 ops/s | 2–3 ms | 3–59 ms | 0 |
| 10 | ~900–1,570 ops/s | 3–5 ms | 7–60 ms | 0 |
| 25 | ~740–1,430 ops/s | 10–16 ms | 42–98 ms | 0 |
| 50 | ~680–1,410 ops/s | 16–49 ms | 70–260 ms | 0 |
| 100 | ~670–1,460 ops/s | 62–122 ms | 76–195 ms | 0 |
| 200 | ~1,010–1,400 ops/s | 142–186 ms | 143–206 ms | 0 |

Booking hold→confirm (distinct guests/seats, fresh event per
level): c=5 ~490–550 ops/s p95 8–10 ms; c=25 ~285–890 ops/s
p95 28–87 ms; c=50 ~260–1,210 ops/s p95 41–192 ms; **zero
errors at every level in every run**. Door check-in, 50
concurrent distinct guests: ~620–2,190 ops/s, p95 21–78 ms,
50/50 entered. 1000 guests instead of 300 did not change the
poll shape (same ceiling, same queueing) — the fingerprint
statement is not guest-count-bound at this scale.

Findings:

1. **The local bottleneck is serialization, not the queries.**
   Throughput is flat from c=1: the synchronous SQLite driver
   runs one statement at a time on the event loop, so concurrency
   only queues — p95 grows roughly linearly with concurrency
   while ops/s stays ~0.7–1.6k for poll. The detected "knee"
   moved between runs (none / c=50) under contention; the honest
   statement is *saturated from the start locally*, which says
   nothing about Neon, where the binding constraints are the
   pool budget (max 2/instance) and invocation rate
   (docs/connection-budget.md: 300 open invitations ≈ 100
   poll req/s). For scale only: that night shape is an order of
   magnitude under this single process's local ceiling — a sanity
   check, **not** a production headroom claim.
2. **A periodic ~50–75 ms stall** appears in poll tails even at
   c=1 (p99/max plateau). Cause not isolated — GC and WAL
   checkpoint are the candidates. Named follow-up, not explained
   away: profile before quoting any tail latency.
3. Writes (booking) saturate lower and noisier than reads, as
   expected for a single-writer store; on Postgres this is the
   pool/row-lock shape `load:pg` already measured (queueing
   exactly at pool max 2, zero errors).

### B. Network drop / reconnect idempotency

All invariants held in every run (11/11 harness checks):

- **Lost-ack batch resend:** 30 queued check-ins synced, ack
  discarded, identical batch resent twice concurrently → **0 new
  rows**, 60/60 replays answered `alreadyEntered`.
- **Same-operationId storm:** 20 racing retries of one scan →
  exactly **1 row**, 20/20 ok, exactly 1 first entry.
- **Same-guest duplicate storm:** 20 scans with distinct
  operationIds (two door tablets) → exactly **1 first entry**,
  20/20 ok.
- Client half already exists and is pinned elsewhere: the door
  outbox never drops unsynced entries, drains FIFO in batches of
  200, and only deletes on server ack
  (`src/lib/checkin-queue.ts`, tests/door-idempotency-outbox.test.ts).
  This slice proves the server half under racing reconnects.

### C. Slow DB / DB failure / external failure recovery

- **Slow DB** (+25 ms and +100 ms injected per statement, poll
  at c=10): zero errors; latency carries the delay (p50 ~47–104
  ms) and throughput falls to ~83–186 ops/s. No timeouts, no
  fake-ok, no corruption — the path degrades linearly. Note the
  interaction: injected timer delay plus synchronous-driver
  queueing makes tails worse than the delay alone (+25 ms/stmt
  showed p95 up to ~308 ms under contention).
- **DB down** (every statement throws): 20/20 polls errored
  immediately (max ~1 ms) — honest failure, nothing hangs.
  **Recovery:** first poll after the fault cleared succeeded in
  ~0.5–0.7 ms; post-recovery poll p95 back to baseline shape;
  guest rows verified intact (300/300) after slow→down→recovery.
  Caveat: this injects failure at the adapter boundary; a real
  Neon outage adds connection-timeout behaviour (10 s budget,
  docs/connection-budget.md) that only a preview run can prove.
- **External dependency** (loopback stub; client retries on the
  product poll backoff schedule, base scaled 3000 ms → 40 ms and
  labelled): 503 ×3 then 200 recovered in 4 attempts; a hang
  past the 150 ms client timeout recovered on the next attempt.
  Attempt counts and schedule shape transfer; wall times do not.
  Gap named honestly: **there is no generic external-retry
  wrapper in the product** — AI calls carry their own timeouts
  (15 s text / 30 s vision), and the poll schedule is the only
  shared backoff. Whether that is enough is a synthesis decision,
  not something this stub proves.

### Limits and open proofs (slice C)

- No production-shaped load number exists yet: preview
  deployment + scratch Neon branch (`load-preview-p95`,
  `load:pg` against real PG) remains the open proof, as already
  recorded in docs/connection-budget.md.
- The ~50–75 ms periodic stall is unprofiled.
- Real-network behaviour (venue Wi-Fi loss mid-request, TLS,
  pooler queueing under a genuine outage) is modelled, not
  measured. The outbox/idempotency invariants are the part that
  must hold regardless — and do, under racing replay.
- Memory: RSS grew ~107–152 MB → ~158–194 MB across a full run
  (includes seeding + all phases; no leak signal at this scale,
  and no soak test was run — a long-duration soak is still owed
  before any "runs all night" claim).

### Reproduce

```sh
npx tsx scripts/wellarch-load-failure.ts          # table, exit 1 on invariant failure
npx tsx scripts/wellarch-load-failure.ts --json   # machine-readable
WELLARCH_GUESTS=1000 npx tsx scripts/wellarch-load-failure.ts
npx vitest run tests/wellarch-c-load-failure.test.ts
```

---

## Final synthesis

_Placeholder — written when slices A–D have all landed, from
their evidence sections above. No verdict is pre-written here._


## Coordinator synthesis (merged)
Wiring completed: PoolSaturated/CircuitOpen -> 503+Retry-After in api handleError; guest CSV export Cache-Control no-store; operator metrics compose poolHealth + rateLimitStoreHealth; PgAdapter records recordDbQuery per verb (no SQL/params). Request-level recordRequest has no single funnel (middleware excludes /api by design) — named owed, DB/pool/rate-limit metrics are live. Limits: per-instance pool max 2 (~100/40/20 qps at 20/50/100ms), shed at 24 waiters, circuit 5 failures/5s, poll local ~0.7-1.6k ops/s sync-bound, booking/check-in zero errors c=50, idempotency exact-once proven. Production-shaped numbers still need preview+scratch Neon; alerting deferred by Shady.
