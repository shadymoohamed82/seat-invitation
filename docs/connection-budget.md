# Connection budget — Vercel serverless × Neon pooling

Hardening slice A (load/connections). The numbers below are read
from the code at this revision; re-derive them before quoting
them after a change. Sources: Neon connection-pooling and
serverless-pooling guides (neon.com/docs/connect/connection-pooling,
neon.com/docs/guides/serverless-connection-pooling).

## The one rule

Total client connections = concurrent instances × per-instance
pool max. Instances are the variable you do not control, so the
per-instance max is kept at **2 total** — one shared pool for the
app adapter and Better Auth (`src/lib/pg-pool.ts`,
`PG_POOL_BUDGET`, `getSharedPgPool`). Before slice A, Better Auth
built its own bare pool and the real budget was 2 + 2 = **4 per
instance**, with no TLS object, no timeouts (node-postgres'
`connectionTimeoutMillis` defaults to 0 = wait forever), no
keepAlive, and no idle-`error` listener (one idle client dropped
by Neon would have killed the instance as an unhandled
exception).

| Knob | Value | Why |
| --- | --- | --- |
| `max` | 2 / instance | One client can sit in a booking/door transaction while a poll/read uses the other; a third query queues in-process instead of opening another pooler connection. Neon recommends 1–2 per serverless container behind its pooler. |
| `idleTimeoutMillis` | 30 s | Frozen instances return pooler slots instead of holding them. |
| `connectionTimeoutMillis` | 10 s | Bounded (never wait-forever), long enough for a Neon scale-to-zero resume. |
| `query_timeout` | 120 s | Client-side timer bounding a hung query; no server startup parameter reaches the pooler. Still allows migration table-rebuilds on the same pool. |
| `keepAlive` | on | A silently dropped idle connection is detected before a door scan pays for it. |
| TLS | verified (`rejectUnauthorized: true`), `sslmode` stripped from the URL | TLS configured in exactly one place (Wave 5 P1-4). `PG_SSL_VERIFY=0` is emergency rollback only. |

Deliberately not set: `statement_timeout`, `lock_timeout`,
`idle_in_transaction_session_timeout` — they ride the startup
packet and their acceptance by Neon's transaction-mode pooler is
unproven from here. Probe on a preview deployment before adding.

## Pooled endpoint is mandatory for app traffic

`DATABASE_URL` must be the Neon **pooled** connection string
(hostname label ends in `-pooler`). PgBouncer in transaction
mode accepts up to 10,000 client connections and multiplexes
them onto `default_pool_size` = 90% of the compute's
`max_connections` (≈104 total on a 0.25 CU compute, so ≈93
backend connections). The direct endpoint spends
`max_connections` itself: 100 warm instances × 2 = 200 attempted
connections against a ~104 cap is connection exhaustion on the
night, however small each pool is. Direct is for
migrations/admin that need a continuous session (our migrations
take transaction-scoped advisory locks, so they also survive the
pooler). `createPgPool` now warns in logs when the hostname looks
like a Neon direct endpoint; it never fails, because
migration/admin runs legitimately use it.

Worked example, pooled: 100 concurrent instances × 2 = 200
client connections to PgBouncer (cap 10,000), multiplexed onto
≤ ~93 backend connections on the smallest compute; queries queue
at the pooler (`query_wait_timeout` 2 min) rather than failing.
The binding constraint at our scale is therefore query rate and
function invocations, not connection count — see poll math.

## Poll math (the real load)

Three 3 s pollers, all pausing while the tab is hidden, all
fingerprint-first (full payload only on change):

| Poller | Statements per tick (flags OFF) | Notes |
| --- | --- | --- |
| Invite version (`/api/invite/[token]/version`) | 1 | Maturity B: guest status + event id ride the UNION-ALL fingerprint as extra branches, scoped by a token subquery (was guest-by-token SELECT \* + fingerprint = 2, and the guest row's token/entry-code/phone/answers crossed DB→app every tick). Read rate-limit is memory-first (0 DB). Access/lifetime gates are 0 queries while their flags are OFF; budget +2–3 statements/tick when they flip. |
| Dashboard version (`/api/events/[id]/version`) | 1 | Slice A: existence + fingerprint in the same statement (was `getEvent()` SELECT \* + fingerprint = 2). |
| Door still-outside (`/api/checkin/still-outside`) | 4 | `getEvent()` + door-credential hash lookup + `stillOutside()` 2 statements (slice A cut stillOutside 5→2; maturity B corrected this row — the credential check is a real statement, and narrowed the guest select from `g.*` to named columns so token/entry-code/phone/answers no longer cross DB→app per tick). PIN check itself is in-memory. One door tablet ≈ 1.3 statements/s — negligible beside the guest poll; merging the event+credential reads is named, not done (auth-adjacent, separate slice). |

300 guests with the invitation open = 100 version requests/s =
100 statements/s of indexed point/aggregate reads (maturity B;
was 200), plus ~100 function invocations/s. That is the number to watch (Vercel
invocation cost and Neon compute), not connections. Slice A
keeps the healthy 3 s cadence (the product's live feel) and cuts
the pathological cases instead: ticks never overlap (a slow tick
no longer stacks concurrent polls from one tab), every delay is
jittered ±15% (tabs that mounted together drift apart), and
failures back off 3 s → 6 s → 12 s → 24 s → 30 s cap
(`src/lib/shared/poll-schedule.ts`), so an outage or offline
venue Wi-Fi no longer means every tab hammering every 3 s
forever. Maturity B moved the last bare `setInterval` poller —
the door outbox sync (15 s) — onto the same schedule (drain
failure backs off to a 30 s cap, hidden tabs skip, focus/online
still drain on return). When a fingerprint does change, every open tab refetches
the full payload within one cycle — inherent to the design;
jitter spreads that wave over ~0.9 s instead of one instant.

## Load proof, honestly

- `npm run load:test` (fetch-based, booking path),
  `scripts/k6/night-300.js` (300-guest night) and
  `npm run load:poll` (maturity B: N invite pollers at the real
  3 s cadence + one dashboard poller — the sustained read shape)
  create and delete their own scratch event. Slice A made
  "never against live" code, not a comment: all refuse any
  non-loopback `BASE_URL` before the first request, with no
  override env var.
- The read-only `scripts/load-preview-p95.ts` additionally
  accepts a Vercel **preview** deployment (maturity B) under
  three locks: https `*.vercel.app` preview-shaped hostname,
  production hostname refused outright, and
  `LOAD_PREVIEW_CONFIRM` equal to the exact hostname. That is
  where production-shaped read p95 comes from; preview numbers
  measure that deployment + its database branch and are never
  quoted as live p95.
- `npm run load:pg` (maturity B) measures the three poll
  statements at the DB layer under concurrency 1–16 through a
  max-2 pool, against a loopback scratch Postgres
  (`PG_LOAD_URL`, scratch-named) or, labelled as such, the
  pg-mem dialect emulator. Emulator timings are not Postgres
  timings; the queueing shape (throughput flat, latency linear
  past pool max) is the transferable part.
- Local numbers measure a local build on SQLite (single writer,
  WAL) or a scratch Postgres — they are a ceiling/floor sanity
  check, not a Neon/Vercel prediction. The production-shaped
  proof still needs a preview deployment + scratch Neon branch;
  do not quote local p95 as the night's p95.
- Measured 2026-12-17 (maturity B, local production build on
  scratch SQLite, this machine under parallel load):
  `POLLERS=300 POLL_SECONDS=30 npm run load:poll` — 3,000
  requests in 30.0 s = 100.0 req/s sustained, all 200, p50
  4 ms / p95 7 ms / p99 11 ms / max 25 ms, scratch event
  deleted. Load-preview same stack: `/` p95 173 ms,
  `/templates` 74 ms, wedding sample 52 ms, `/api/health`
  7 ms (20 samples/path). `npm run load:pg` on pg-mem (no real
  Postgres available in that environment): throughput flat
  past pool max 2 while latency grows linearly (invite
  fingerprint ~64 ops/s at c=16, p95 344 ms emulator time) —
  the queueing shape only, never quoted as Postgres numbers.
- **Real-PG load run 2026-12-17** (base `6f2f5d4`, same free
  loopback PostgreSQL 16.16 scratch cluster as the backup
  drill, `seat_load_scratch`, 300 guests, pool max 2,
  200 ops/level, this shared-CPU machine under parallel
  load): zero errors at every level. inviteVersionByToken
  67→166 ops/s from c=1→16 (p95 67→178 ms),
  eventVersionIfExists 101→180 ops/s (p95 60→171 ms),
  stillOutside 32→83 ops/s (p95 88→286 ms);
  poolWaitingMax 0 at c≤2, 2/6/14 at c=4/8/16 — queueing
  exactly at the pool budget, as designed, with no errors.
  Honest scope: local loopback Postgres on a contended
  machine; these prove correctness under concurrency and
  the queueing shape on real PG, and are **not** a
  Neon/Vercel night p95. The preview-deployment run
  (preview + scratch Neon branch) remains the open
  production-shaped proof.
- Rate limits shape every load test: booking/check-in buckets
  are per-token/per-event, reads 120/min per identity
  (memory-first per instance). A single-IP load generator that
  ignores this measures the limiter (429), not the path — the
  k6 header documents the chosen rates; do not loosen thresholds
  to make a red run green.

## Operator checklist

1. `DATABASE_URL` on Vercel = pooled (`-pooler`) string. If logs
   show the direct-endpoint warning outside a migration run, fix
   the env var — that is the exhaustion path.
2. Never raise `PG_POOL_BUDGET.max` to fix queueing: raise
   instances/compute or cut statements per tick first. Doubling
   max doubles client connections at every scale-out.
3. Before flipping access/lifetime flags ON, re-budget the
   invite/door poll rows above with the gates' queries included.
4. Watch pooler queueing and function invocations on the night,
   not just errors: sustained 100 req/s of polls is expected
   with 300 open invitations; a multiple of that means tabs are
   stacking or backing-off clients are retrying in sync.
