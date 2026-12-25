# Engineering readiness — scale, abuse, a11y (SaaS-eng slice)

Audit of code (not docs) at base `3f4b189`, fixes implemented
checks-first in `tests/saas-eng.test.ts` (21 source pins failed
before, 23 tests pass after, including behavioural limiter/audit
tests). Status words: **implemented** = code + test in this slice
or already live in base; **partial** = bounded but not complete;
**flag-off** = built, deliberately OFF; **documented-only** =
written, not built; **missing** = named gap, not built.

## What the audit found (numbers)

- 113 API routes; 110 already rate-limited. The 3 unlimited were
  `GET /api/venues/[id]/photo` (public, ~270 kB decode per
  cache-bypass hit), `GET /api/openapi.json` (456 KB public body),
  `GET /api/auth/better/status`. Now 113/113 limited.
- The heaviest reads (guest CSV export, operator
  overview/ledger/search/erasure/audit — each also writes an audit
  row — and private hall-photo decode) rode the `read` preset:
  120/min **per instance**, memory-first, so the effective cap grew
  with scale-out. Now `expensiveRead`: 30/min, shared store,
  fail-closed. No UI polls these routes (verified by grep).
- Public assets get `asset`: 600/min/IP, memory-first, no DB
  account lookup — bounds cache-bypass origin abuse without
  429-ing a venue NAT of guests first-loading one photo.
- Unbounded lists: event listing (now cap 1000, deterministic
  `created_at DESC, id DESC`), audit limit (clamped 1–500, NaN→100),
  live sessions (100), owned events (1000), door search `q`
  (200 chars before lookup/filter).
- Indexes: migration `047-scale-indexes.sql` (additive,
  idempotent) — erasure queue, pass ledger order, workspace events
  by date, live sessions, template library. Hot paths were already
  covered by 040/041/042; no other missing leading index was found
  on a hot query.
- A11y/RTL: placeholder-only inputs (captions, gift links, program
  rows in invitation editor / hall picker / wedding-film settings)
  now carry `aria-label` from the same dictionary key (no new
  copy); physical `text-left/text-right/right-2` → logical
  `text-start/text-end/end-2`; account inputs no longer remove the
  global focus-visible outline.

## Status table

| Area | Status | Evidence / gap |
|---|---|---|
| Tenant isolation (scoped listing, per-account queries) | implemented | `listEventsWhere` refuses unscoped/tautology scope; route authz matrix in base |
| Rate limiting, all routes | implemented | 113/113 routes limited; presets in `src/lib/rate-limit.ts` |
| Expensive-read abuse bound | implemented | `expensiveRead` 30/min shared-store (this slice) |
| Public-asset abuse bound | implemented | `asset` 600/min memory-first (this slice) |
| Bounded list endpoints | partial | Caps above; true limit/offset pagination through `listVisibleEvents` + home UI is **missing** — an account past 1000 events loses oldest from the list (direct links unaffected) |
| Operator queues (activation/erasure) | partial | Indexed (047) + expensiveRead; queue payloads themselves still unbounded rows + per-row erasure preview (feature-owned, not this slice) |
| DB indexes, hot paths | implemented | 040/041/042 + 047; deploy must run `db:migrate` |
| PG pool budget / TLS / timeouts | implemented | `src/lib/pg-pool.ts`, max 2/instance, shared app+auth |
| Concurrency (booking/door/idempotency) | implemented | Row locks + advisory operation lock in base; not re-opened without evidence |
| Batch input caps | implemented | Zod array maxima (guests 2000, bulk 600, sync 200, layout 34…) + 12 MB body cap |
| Accessibility labels/focus | partial | This slice's labels/focus; axe-core gate adopted 2026-12-22 as manual-local (`npm run test:a11y`, named surfaces EN/AR 390px); a local ci.yml axe step is unpushed and excluded from the final push (workflow permission), so axe is not a CI gate; every-surface coverage still **missing** |
| RTL logical properties | partial | Fixed surfaces above; seat-map absolute positioning is intentionally physical (venue geometry) |
| Dark-mode contrast tokens | implemented | Token contrast tests in base; not re-audited here |
| Error/loading boundaries | implemented | Root `error.tsx`/`global-error.tsx`/`loading.tsx` + per-route loading in base |
| Account authority / team / access lock | flag-off | Built behind flags, OFF until operating requirements verified |
| Object storage (R2) | flag-off | Adapter built, OFF; data-URL fallback live |
| Sentry / uptime alerting | documented-only | Prepared, activation deferred by Shady |
| Load proof at commercial scale | missing | No sustained multi-instance load test against Neon pooler; pool `waiting` signal exists (`poolStats`) |
| Statement/lock timeouts on PG | documented-only | Deliberately not set — Neon pooler acceptance unproven (`pg-pool.ts` header) |

## NOT done (honest)

- No pagination UI/API contract change (cap only, named above).
- Operator queue payload caps + erasure-preview N+1 (feature-owned).
- No full axe/RTL sweep of every surface: axe gate is manual-local on named surfaces only (local ci.yml axe step unpushed/excluded from final push — not a CI gate); dashboard not in its surface list.
- Migration 047 not applied anywhere by this slice — deploy runs
  `db:migrate`; code works without it, just slower.
- No flag flips, no automatic sending, no paid services.
