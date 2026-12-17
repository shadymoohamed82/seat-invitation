# Well-Architected A — concurrency, capacity, DB/network resilience

Scope owned by this slice: new `src/lib/resilience.ts` +
`src/lib/resilience-ops.ts`, `src/lib/pg-pool.ts`,
`src/lib/rate-limit.ts`, `tests/wellarch-a-resilience.test.ts`,
this doc. No flag flips, no automatic sending, `CRON_SECRET`
untouched. Everything below is wired into the live pool /
rate-limit paths, not a standalone library waiting for adoption —
except where the not-done list says otherwise, plainly.

## What was already right (kept, not rebuilt)

- One shared pool, `max: 2`/instance, verified TLS, bounded
  `connectionTimeoutMillis` (10 s), `query_timeout` 120 s,
  keepAlive, idle-error listener (`docs/connection-budget.md`).
- Rate limiting on a shared atomic counter, fail-closed presets,
  memory-first `read`/`asset`.
- External fetches already carry `AbortSignal.timeout`
  (object storage, vision, Sentry) — no change needed there.
- Idempotency where it matters already exists (operation-id
  advisory lock, agent/automation idempotency keys).

## Gaps found and fixed

### 1. Unbounded pool queue (backpressure)
`pool.query`/`pool.connect` queued without limit behind 2
clients; the only bound was the 10 s connection timeout, after
which the request failed anyway — having held the instance (and
the guest) for 10 s. Now: at **24 waiting callers** new work is
shed immediately with `PoolSaturatedError`. A transaction already
holding a client is never shed mid-transaction.

Capacity math (per instance, 2 clients, Little's law):
- 20 ms queries → ~100 queries/s ceiling; 50 ms → ~40/s;
  100 ms → ~20/s. The fix for a saturated instance is fewer
  statements or more instances/compute, never a bigger `max`
  (connection budget doc).
- 24 waiters at 50 ms/query drain in ~600 ms — a legitimate
  burst survives; a cascade sheds in ~0 ms instead of 10 s.

### 2. No circuit breaker
A dead/unreachable DB made every request pay the connection
timeout in sequence. Now a per-pool circuit opens after **5
consecutive transient failures**, fails fast for **5 s**, then
admits exactly one half-open probe. Only transient errors count
(connection class `08*`, `53300`, `57P03`, node socket errors,
connection-terminated messages); a constraint violation proves
the DB is up and resets the count. `57014` (query canceled /
statement timeout) is deliberately not transient — retrying or
circuit-tripping on a slow query punishes the wrong thing.

### 3. Retry — read-only only, never writes
Standalone **read-only** statements (`SELECT`, `WITH…SELECT`
without data-modifying CTE or locking clause) get **one retry**
on transient failure, full-jitter backoff (50 ms base, 250 ms
cap, 2 s elapsed ceiling). Writes are never retried: a drop
after commit is indistinguishable from one before it, and blind
retry is how one booking becomes two. `withRetry` enforces this
structurally — it refuses to retry unless the caller declares
`idempotent` or supplies an idempotency key. The rate-limit
claim is never retried (the upsert increments; retry would
double-count).

### 4. Request lifecycle bound on the rate-limit claim
The shared-store counter claim waited behind a hung DB with only
the 120 s pool `query_timeout` as a bound. Now one **5 s budget**
covers queue + claim (long enough for a Neon scale-to-zero
resume). On timeout the preset fail mode decides (fail-closed →
429, `import` → memory fallback). Honest limit: the abandoned
upsert may still land and count the hit — conservative, never
under-counts abuse. `RequestBudget` generalises this: child
operations get the remaining budget, not a fresh full timeout.

### 5. Tenant fairness + bulkhead on counter claims
Counter claims could occupy the whole pool queue ahead of
booking/door work, and one bucket's burst could starve others.
Now a tenant-fair bulkhead: **4 claims in flight** per instance
(pool max is 2, so at most 2 claimants queue inside the pool),
**2 per bucket**, queue **64**, round-robin dequeue across
buckets, queue wait bounded by the same 5 s budget with the
entry removed on timeout (no zombie claim). Fairness unit is
the hashed bucket key — see not-done for per-account fairness.

### 6. Memory bound on in-memory rate-limit buckets
The old prune removed only expired buckets; key rotation inside
one window grew the map without bound (memory-exhaustion vector
on the memory-first presets). Now hard-capped at **10,000**
buckets: expired first, then oldest-inserted. Evicting a live
bucket resets its count — bounded memory over perfect
per-instance counting, only under >10k live buckets/instance.

### 7. Slow-query / slow-check metrics hooks
Every pool query is timed as `pg.<verb>` (transaction queries
`pg.tx.<verb>`), every rate-limit check as `ratelimit.<preset>`:
count, errors, slow count (≥1 s queries / ≥500 ms checks),
duration buckets, max. Cardinality-capped with an `__other__`
overflow, label + duration only — never SQL text, params, keys,
IPs or ids. Slow operations also emit one warn log line.
`poolHealth(pool)` exposes occupancy + saturation + circuit +
metrics; `rateLimitStoreHealth()` exposes the bulkhead.

### 8. Smaller bounds
- Standalone non-DDL pool queries carry a **60 s** per-query
  `query_timeout` (pool-level 120 s remains for DDL and
  transaction-client queries, i.e. migrations). Honest limit:
  node-postgres' `query_timeout` bounds the caller's wait and
  errors the query; it does not guarantee the server stops the
  statement or the client is instantly reusable.
- `keepAliveInitialDelayMillis: 10 s` — a dead pooled socket is
  detected in ~10 s, not on the next door scan.

## Numbers (honest)

- New tests: `tests/wellarch-a-resilience.test.ts`, **20/20
  pass** (unit + real-pool-against-refused-endpoint wiring).
- Neighbouring regression: hard-a load/connections, maturity-b
  pool drill, rate-limit v28/spoof/x5/door-pin/resend, metrics,
  health — **112/112 pass** (one vitest worker RPC timeout under
  parallel load, unrelated to assertions).
- `tsc --noEmit` clean at this tree state.
- **Not** load-tested against Neon or a live deployment in this
  slice; the capacity figures above are arithmetic from the
  budget constants, not measurements. No claim otherwise.

## Not done (named, owned by follow-up slices)

1. **503 mapping**: `PoolSaturatedError` / `CircuitOpenError`
   currently surface through existing route error handling
   (500-shaped). Mapping them to 503 + `Retry-After` in
   `src/lib/api.ts` is outside this slice's ownership.
2. **Operator metrics composition**: `poolHealth()` /
   `rateLimitStoreHealth()` / `operationMetricsSnapshot()` are
   not yet composed into `GET /api/operator/metrics` (route
   outside ownership). Until then the warn log + these exports
   are the visibility.
3. **`statement_timeout` / `lock_timeout`**: still not set —
   they ride the startup packet and Neon pooler acceptance is
   unproven from here (existing decision in `pg-pool.ts`).
   Probe on preview before adding; the client-side bounds above
   are the interim.
4. **Per-account tenant fairness**: fairness unit is the
   rate-limit bucket; routes do not uniformly thread account
   identity into keys, so aggregate per-account fairness needs
   that threading first.
5. **Route-level request deadlines**: `RequestBudget` is wired
   into the rate-limit claim; applying an end-to-end budget per
   route (and `maxDuration` alignment) is a route-layer slice.
6. **Callback-form pool calls** delegate unwrapped (no metrics /
   circuit). No current caller uses that form; correctness was
   chosen over coverage.
7. **Distributed bounds**: circuit/bulkhead/metrics are
   per-instance by design (serverless instances share the DB,
   not memory). They protect this instance's queue and the
   shared pool; they are not a global limiter.
