# Production readiness — checklist, env inventory, honest status

One page that says what is actually wired, what is OFF, and what
only Shady can switch on. Names only for env vars — values live
in Vercel, never in this repo or chat. Last verified against
base `36d19ca` (2026-12-17 — historical). Migrations run `000`–`055` (next free `056`; 054 = studio create operation key, publish idempotency; 055 = tombstone event indexes). Verified 2026-12-28 (REC-6, board record): remote/live head `059f7cfce7be0`, CI #525 literal completed/success + CodeQL #320 success, Vercel READY same sha, EN/AR text-verified (not visual proof). REC-7C docs reconciliation 2026-12-29 is local until union push. The scheduled weekly screens job (run 52090184075, 2026-12-27) FAILED at the seed step — root cause: the job sets no `GUEST_TOKEN_PEPPER`, so demo seeding fails closed since migration 052; exact pending diff in `docs/ci-workflow-pending.md`, blocked on workflow-push permission (see `docs/STATUS.md`). This page is detail; `docs/STATUS.md` is the authoritative status.

## Checklist

| Area | Status | Evidence |
|---|---|---|
| Structured logging | ✅ live | `src/lib/logger.ts` — one JSON line per event on stdout (Vercel logs), credential-shaped substrings redacted at the single funnel |
| Unhandled server errors | ✅ live | `src/instrumentation.ts` `onRequestError` → same log + Sentry path; route pattern + digest only, never raw URL/headers/body |
| Error alerting (Sentry) | ⏸ OFF, Shady action | Zero-dependency envelope hook `src/lib/sentry.ts`, scrubbed fields only, no-op without `SENTRY_DSN`; steps in `docs/observability-setup.md` §1 |
| Uptime monitor | ⏸ OFF, Shady action | `GET /api/health` exists (below); free monitor steps in `docs/observability-setup.md` §2 |
| Operational metrics | ✅ live (operator-only) | `GET /api/operator/metrics` (`src/lib/metrics.ts`) — per-instance uptime, log/error counters, health-probe buckets since instance start; counts only, reset on deploy, `tests/metrics.test.ts`; thresholds/runbook `docs/observability-setup.md` §3 |
| Health endpoint | ✅ live | `200 {status:"ok",db:true,commit}` / `503` degraded, no counts/secrets, `no-store`, memory-first rate limit; `tests/health.test.ts` |
| Security headers | ✅ live | `next.config.ts`: `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; base-uri 'self'`, `Permissions-Policy` (camera self only — door QR scan), HSTS on Vercel only (no preload until the custom domain exists); pinned by `tests/security-headers.test.ts` |
| Full CSP (script-src) | ✅ live | Nonce round landed: `src/lib/shared/csp.ts` + `src/middleware.ts`, script-src `'self' 'nonce-…' 'strict-dynamic'` (no unsafe-inline/eval in prod), pinned by `tests/csp-nonce.test.ts`; style-src `'unsafe-inline'` is the one pinned exception (React style attrs + print/Scalar) |
| Rate limits | ✅ live | `src/lib/rate-limit.ts` — shared-store fixed-window counters, fail-closed presets for auth/booking/check-in/door PIN, memory-first `read` preset; boundary-burst trade documented in the file header |
| Backup / restore | ✅ drilled | `docs/backup-drill.md` — scratch drill PASS, restore refuses non-empty target, checksum verified. Cadence: before schema deploys + weekly once paying events exist. No PITR claim; Neon history window not yet drilled |
| Bundle budget | ✅ gated | `npm run check:bundle` in CI; invite 178.0/190 kB gzip at `cba5e38` (`docs/perf-budget.md`) |
| Feature flags | ✅ core default-ON, staged OFF named | Account authority, teams, link-lifetime, `AGENT_TOOLS`, `AGENT_AUTOMATION`, AI phrasing ship default-ON with explicit-off rollback; access lock, Better Auth providers, agent model execution stay OFF; MCP has no exposure and no flag; no flag flips before its operating requirements (`docs/flag-on-final-checklist.md`) |
| Crawler policy | ✅ live | `src/app/robots.ts` + `sitemap.ts` — public pages only; invite/door/host/operator/api disallowed, pinned by `tests/ready-c-route-isolation.test.ts` |
| Automatic sending | ✅ none | No code path messages guests/hosts on its own; alerts (when enabled) go to Shady/operator only |

## Shady-only actions (exact)

1. **Sentry DSN** — sentry.io free Developer project (Node.js) →
   copy DSN → Vercel → `seat-invitation` → Settings →
   Environment Variables → `SENTRY_DSN` (Production) → redeploy
   → reply **done**. Full steps: `docs/observability-setup.md` §1.
2. **Uptime monitor** — UptimeRobot free → HTTP(s) monitor on
   `https://seat-invitation.vercel.app/api/health`, 5-minute
   interval, alert to Shady's email, optional keyword
   `"status":"ok"` → reply **done**. Steps: §2 of the same doc.

Until both replies, the honest state is: health endpoint +
structured logs + operator metrics exist, nobody is paged
automatically. (Sentry DSN/uptime activation deferred by Shady
until development finishes — prepared, not raised.)

## Environment variables (names only)

### Required in production

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Postgres (Neon) connection; injected by the Vercel/Neon integration. When set, SQLite is ignored |
| `CRON_SECRET` | Demo-reset cron auth; auto-provisioned by Vercel. Never touch, never invent locally |

### Optional — feature behaviour (all default OFF / safe)

| Name | Purpose |
|---|---|
| `DATABASE_PATH` | SQLite file for deliberate local/scratch runs only. On Vercel, or in production without an explicit path, a missing `DATABASE_URL` is a startup refusal — never a silent ephemeral SQLite fallback |
| `HOLD_MINUTES` | Seat-hold length override (default 5) |
| `GEMINI_API_KEY` | AI writing assistant; unset → 503 + manual compose fallback. Server-only |
| `GEMINI_MODEL` | Model override |
| `AI_DAILY_BUDGET_RPD` | AI daily budget guard (default 500) |
| `AI_ORG_QUERY_PHRASING` | AI phrasing of organizer answers, default ON (unset/`on`, key-gated, template fallback); `off` disables |
| `NEXT_PUBLIC_SITE_URL` | Canonical base for OG/metadata URLs |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Public support inbox shown in product (unset → hidden) |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | Public support number, digits with country code (unset → hidden) |
| `PG_SSL_VERIFY` | Emergency rollback only: `0` disables Postgres TLS verification and logs a loud warning. Leave unset |
| `WEBHOOK_MASTER_KEY` | Webhook signing master key (≥32 chars, operator-set, never `CRON_SECRET`). Unset/short → webhook delivery fails closed: no endpoint can be added and no delivery leaves (S5b). Whether it is set in production was **not verified** in the finishing docs pass — verify in Vercel before claiming live webhook delivery; last recorded state (2026-12-18) was unset |
| `SENTRY_DSN` | Enables scrubbed server-error alerts (above). Unset → complete no-op |
| `SENTRY_ENVIRONMENT` | Sentry environment tag (default production) |

### Staged flags — OFF until their own gate (do not flip casually)

| Name | Gate |
|---|---|
| `AUTH_BETTER_ENABLED` | Better Auth Google/Microsoft sign-in (`on` only) |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Better Auth config, set with the flag |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google provider, set with the flag |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Microsoft provider, set with the flag |
| `ACCESS_LOCK_MODE` | Access lock stages: `off` (default) / `shadow` / `enforce-publish` / `enforce` |
| `ORGANIZER_ACCOUNT_AUTHORITY` | Account-based organizer authority (default-on; explicit `off`/`0`/`false` rolls back) |
| `TEAM_WORKSPACES` | Team workspaces (default-on; explicit `off`/`0`/`false` rolls back) |
| `LINK_LIFETIME_MODE` | Invitation link-lifetime: `enforce` (default, unset) / `shadow` / `off` rollback |
| `AGENT_TOOLS` | Agentic tools runtime (migration 044): deterministic core ON by default (unset/`on`); explicit `off` = routes 404 (`docs/agentic-tools.md`) |
| `AGENT_AUTOMATION` | Event-driven automation core + durable outbox (migration 045): exact `on` only, off by default; domain emit wired flag-off, no scheduled worker, no route (`docs/agent-automation-events.md`) |
| `PHOTO_OBJECT_STORAGE` | R2 photo object storage: complete R2 config engages (unset or `1`); explicit `off` holds; data-URL fallback (`docs/object-storage-r2.md`) |

### Platform-provided (Vercel sets these; never set by hand)

`VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_GIT_COMMIT_SHA`,
`NODE_ENV`.

Script-only names (`BASE_URL`, `HOST_SECRET`, `EVENT_ID`,
`OUT_DIR`, `CHROME_PATH`, `DARK`, load-test knobs) belong to
local verification harnesses and are never production config.
