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
| Invite version (`/api/invite/[token]/version`) | 2 | guest row by token + one UNION-ALL fingerprint (7 aggregate branches, 1 statement). Read rate-limit is memory-first (0 DB). Access/lifetime gates are 0 queries while their flags are OFF; budget +2–3 statements/tick when they flip. |
| Dashboard version (`/api/events/[id]/version`) | 1 | Slice A: existence + fingerprint in the same statement (was `getEvent()` SELECT \* + fingerprint = 2). |
| Door still-outside (`/api/checkin/still-outside`) | 3 | `getEvent()` + `stillOutside()` 2 statements (slice A; was 1 + 5 sequential = 6). Credential/PIN checks add 0 on the correct-credential path. |

300 guests with the invitation open = 100 version requests/s =
200 statements/s of indexed point/aggregate reads, plus ~100
function invocations/s. That is the number to watch (Vercel
invocation cost and Neon compute), not connections. Slice A
keeps the healthy 3 s cadence (the product's live feel) and cuts
the pathological cases instead: ticks never overlap (a slow tick
no longer stacks concurrent polls from one tab), every delay is
jittered ±15% (tabs that mounted together drift apart), and
failures back off 3 s → 6 s → 12 s → 24 s → 30 s cap
(`src/lib/shared/poll-schedule.ts`), so an outage or offline
venue Wi-Fi no longer means every tab hammering every 3 s
forever. When a fingerprint does change, every open tab refetches
the full payload within one cycle — inherent to the design;
jitter spreads that wave over ~0.9 s instead of one instant.

## Load proof, honestly

- `npm run load:test` (fetch-based, booking path) and
  `scripts/k6/night-300.js` (300-guest night) create and delete
  their own scratch event. Slice A made "never against live"
  code, not a comment: both refuse any non-loopback `BASE_URL`
  before the first request, with no override env var. A staging
  load test changes the guard in review when staging exists.
- Local numbers measure a local build on SQLite (single writer,
  WAL) or a scratch Postgres — they are a ceiling/floor sanity
  check, not a Neon/Vercel prediction. The production-shaped
  proof still needs a preview deployment + scratch Neon branch;
  do not quote local p95 as the night's p95.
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
