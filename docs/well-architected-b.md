# Well-Architected slice B — background, transfer, isolation, monitoring

Update 2026-12-23: `src/lib/result-cache.ts` was deleted in the
delete-first cost audit (zero production callers, no measured
repeat rate); sections below describing it are historical record,
not live code. Transfer/ops-jobs/metrics parts stand as written.

Scope owned by this slice: `src/lib/metrics.ts`, `src/lib/ops-jobs.ts`,
`src/lib/result-cache.ts`, new `src/lib/transfer.ts`,
`tests/wellarch-b-transfer.test.ts`, this doc. No flag flip, no
automatic sending, no paid service, no new infra. Route/feature
wiring points are named below for their owners — this slice does
not edit routes it does not own, and does not claim they are wired.

## Audit: what already held (verified in tree, not rebuilt)

- **Compression**: `next.config.ts` sets `compress: true` explicitly;
  static imagery/music get `public, max-age=604800, stale-while-revalidate`.
- **Cache headers where it mattered most**: photo routes
  (`halls/[id]/photo`, `venues/[id]/photo`) and `openapi.json` already
  do ETag + If-None-Match + versioned Cache-Control; health, AI chat
  and account data-export send `Cache-Control: no-store`.
- **Expensive-read bound**: `expensiveRead` rate preset (30/min,
  shared store, fail-closed) already covers CSV export and operator
  aggregates; `read`/`asset` are memory-first so polls don't pay a
  DB counter upsert. Rate limiting itself is DB-atomic cross-instance.
- **Bounded lists in places**: event listing, audit log, operator
  lists and automation batches use `LIMIT ?`; AI query caps names.
- **Background substrate exists**: automation outbox (bounded retry,
  lease recovery, dead letters) + `ops-jobs.ts` shared retry policy;
  one cron (`/api/demo/reset` daily). No `waitUntil`/`after()` usage.
- **Result cache** was already tenant-scoped, PII-refusing, LRU+TTL.

## Gaps found (named, with the fix in this slice or its owner)

1. **No request/DB metrics at all.** Metrics counted log events and
   health probes only — no latency, throughput, error rate, bytes,
   DB time, or slow-query signal. → Fixed in `metrics.ts` (below);
   call sites (`recordRequest`/`recordDbQuery`) still need wiring by
   the api/db owners.
2. **Guest CSV export lacks `Cache-Control: no-store`**
   (`src/app/api/events/[id]/export/route.ts`) although the file
   carries entry codes + phones; account data-export already sends
   it. → Owner fix: `transferHeaders({ cache: "no-store", compressible: true })`.
   Not edited here (route not owned).
3. **Unbounded reads remain**: `buildGuestCsv` selects all guests for
   an event (`guest-csv.ts`), `listVenues` selects all venues,
   backup selects whole tables (`backup.ts`). Backup is operator/
   background-shaped by nature; guest CSV is inline today regardless
   of event size. → `planWork()` gives the admission decision;
   owners wire chunking/background past 2,000 rows.
4. **No pagination standard**: each list invents its own limit (or
   none); no cursor convention, deep-offset cost unbounded.
   → `parsePageParams`/`paginate`/`pageFromRows`/`pageSql` in
   `transfer.ts` (limit ≤ 200, offset ≤ 100k, opaque keyset cursor,
   limit+1 hasMore without COUNT).
5. **Count-based limits under-price heavy tenants**: rate limits
   bound request count, not simultaneous expensive work or weighted
   cost — one tenant's export/AI flood can hold the instance/DB pool.
   → `TenantConcurrencyLimiter` (per-tenant cap strictly below
   global, reject-fast + Retry-After, hashed tenant keys) and
   `TenantCostBudget` (token bucket) in `transfer.ts`;
   `admitJob`/`fairDispatchOrder` in `ops-jobs.ts`; per-tenant cache
   quota in `result-cache.ts`.
6. **Cache could be filled by one tenant** (global LRU only, no byte
   budget) and had no stale-while-revalidate, so expiry stampedes
   the model. → Per-tenant ceiling (default ¼ of cache) evicting the
   flooding tenant's own entries, 2 MiB total byte budget,
   `getStale()` flagged-stale inside a 60 s grace.
7. **No fair job dispatch**: nothing stopped one tenant's queued
   jobs running as one blocking block, or low priority starving.
   → Round-robin-across-tenants `fairDispatchOrder` with priority
   aging (+1/5 min, cap +10), bounded `claimBatchSize` (≤ 50),
   `shouldCheckpoint`, `leasePlan`.

## What this slice implements

### `src/lib/transfer.ts` (new)
- Pagination: `parsePageParams` (clamps hostile input, never widens),
  `encodeCursor`/`decodeCursor` (versioned, opaque, garbage dropped),
  `paginate`, `pageFromRows`, `pageSql`.
- Cache: `cacheControlFor`/`transferHeaders` — `no-store` /
  `private` / `public-short` / `public-immutable`, private by
  default, `Vary: Accept-Encoding` when compressible; `etagForBody`,
  `ifNoneMatchMatches` (weak/list/`*`).
- Compression: `compressionDecision` (≥1 KiB, ≤8 MiB, compressible
  types only, refuses range/no-transform/`gzip;q=0`/already-compressed
  media) + async `gzipBody` (zlib level 6, bounded). For hand-built
  CSV/JSON bodies; framework responses already compress via Next.
- Heavy-work admission: `planWork` — inline ≤2,000 rows / ≤2 MiB,
  background chunked past that (backup/vision always background),
  reject past 200k rows / 64 MiB; `chunkWindows`.
- Isolation: `TenantConcurrencyLimiter` (+ shared `heavyWorkLimiter`),
  `TenantCostBudget`. In-process per instance by design; the
  DB-backed rate limiter remains the cross-instance bound.

### `src/lib/metrics.ts` (extended, backward-compatible snapshot)
- `recordRequest({route, status, durationMs, bytesOut})`: latency
  histogram (10 ms–5 s buckets + overflow), 5xx/4xx counts, error
  rate, slow (≥1 s) count, bytes out, per-route stats, trailing-60 s
  throughput ring + per-minute average, p50/p95 bucket-upper-bound
  approximations (null in overflow — never invented).
- `recordDbQuery({operation, durationMs, ok})`: DB latency histogram
  (1 ms–1 s), errors, max, slow (≥250 ms) total + per-operation.
- Labels are sanitised: route ids (UUID/numeric/long token) collapse
  to `:id`, maps cardinality-capped at 64 + `__other__`. No ids,
  query strings, SQL, or payloads ever enter the registry. Module
  stays free of `node:` imports (client-bundle law, test-pinned).
- Snapshot gains `requests` and `db` sections; existing fields
  unchanged, so the operator metrics route needs no change to
  surface them.

### `src/lib/ops-jobs.ts` (extended)
`admitJob` (tenant/global in-flight caps, bounded queue, shed with
Retry-After), `fairDispatchOrder`, `effectivePriority` (aging),
`claimBatchSize`, `shouldCheckpoint`, `leasePlan`. Existing retry/
dead-letter/redrive/queue-health policy untouched.

### `src/lib/result-cache.ts` (extended)
Per-tenant entry ceiling, total byte budget, `getStale()`
stale-while-revalidate, stats gain `bytes`/`maxBytes`/
`maxEntriesPerTenant`/`staleHits`. Tenant-scoping, PII refusal and
kind allowlist unchanged — approvals/writes/sends still refused.

## Wiring still owed by other owners (NOT done here)

- `recordRequest` in the api funnel (`src/lib/api.ts`) and
  `recordDbQuery` in the DB adapter — until then the new snapshot
  sections read zero. This is the one wiring that makes monitoring real.
- CSV export `no-store` header + `planWork`/limiter admission on
  export/import/AI/photo routes; pagination adoption on list routes.
- Background execution for `planWork: background` outcomes (job
  table/worker) — admission + fairness policy exist; the executor
  is the automation owner's call. Nothing here sends anything.

## Verification

`tests/wellarch-b-transfer.test.ts` (27 tests) + existing
metrics/ops-system/model-routing-cache/cost-ledger suites: 79/79
pass; `tsc --noEmit` clean. Per-instance limits are smoke signals
beside structured logs, not billing sources — same honest limit as
the metrics module already documented.
