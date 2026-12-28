# Deployment

Production: **https://seat-invitation.vercel.app** (Vercel + Neon Postgres).

## How deploys work

- The Vercel project is linked to this GitHub repository. **Git auto-deploy
  is on:** every push to `main` builds and deploys to production.
- Push only green code. CI (GitHub Actions) runs the full test suite on
  every push; a deployment counts as done only when CI is green and the live
  site has been checked.
- The production build command (see `vercel.json`) applies database
  migrations first, then builds:

  ```
  if [ "$VERCEL_ENV" = "production" ]; then npm run db:migrate; fi && npm run build
  ```

  Migrations are versioned SQL files in `migrations/` (000–055, next free
  056), additive
  only, applied with checksums and an advisory lock. A code rollback never
  needs a data rollback.

## Environment variables (production, names only)

Set these in the Vercel project settings. Never commit values, never paste
them into chat or docs.

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Neon Postgres pooled connection string. |
| `CRON_SECRET` | Authenticates the daily demo-reset cron. Do not rotate casually — the cron and the dashboard reset button depend on it. |
| `GEMINI_API_KEY` | AI assistant and hall-photo vision. Without it, AI features honestly report unavailable. |
| `GEMINI_MODEL` | Optional model override. |
| `HOLD_MINUTES` | Optional; seat-hold length, default 5. |
| `NEXT_PUBLIC_SITE_URL` | Optional; canonical URL for links/previews. |
| `ACCESS_LOCK_MODE` | Access-lock stage. **Off in production** — the live product has no price or lock walls. Never set an enforcing stage before the grandfather backfill (`npm run access:backfill`) has run and the operator passkey gate verifies; flipping first locks the operator surface. |
| `AUTH_BETTER_ENABLED` | Better Auth stage (migration 034). **Off by default and off in production** — while off, the handler/status answer 404 and legacy sign-in is untouched. Flipping needs provider setup first (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`/`MICROSOFT_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, names only). |
| `ORGANIZER_ACCOUNT_AUTHORITY` | Account-based organizer authority. **On by default** — do not set it in production; unset is the activated core. Explicit `off`/`0`/`false` is the emergency rollback to the legacy management-link product (retired secrets stay retired, born-owned events stay owned). Legacy secrets retire when the event is saved into an account. |
| `TEAM_WORKSPACES` | Team workspaces (migration 035). **On by default** — do not set it in production. Explicit `off`/`0`/`false` rolls back (team routes 404, tables dormant). Invite accept: bound token + matching signed-in email proves control for that invite; nothing is sent automatically. |
| `AGENT_TOOLS` | Agentic tools runtime (migration 044). **On by default** (explicit `off`/`0`/`false` rolls back; proposer/approval/analytics routes answer 404 while off). Operating requirements: `docs/agentic-tools.md`. |
| `AGENT_AUTOMATION` | Event-driven automation core + durable outbox (migration 045). **On by default, rule-gated** (explicit `off`/`0`/`false` rolls back); nothing is sent automatically — drafts wait for organizer approval, and webhook delivery additionally fails closed unless `WEBHOOK_MASTER_KEY` is set (production set-state not verified in the finishing docs pass; no live delivery claimed). Operating requirements: `docs/agent-automation-events.md`. |
| `PHOTO_OBJECT_STORAGE` | R2 photo object storage. **Complete valid R2 config engages it** (unset or `1`); explicit `off` holds it staged; no live bucket round-trip is claimed; data-URL fallback otherwise (`docs/object-storage-r2.md`). |
| `AI_ORG_QUERY_PHRASING` | AI phrasing of organizer answers. **On by default**, key-gated with deterministic template fallback; explicit `off` disables. Guest/event/meal names are not sent to the phrasing model (placeholders restored deterministically). |
| `LINK_LIFETIME_MODE` | Link-lifetime stage (`off`/`shadow`/`enforce`, migration 037). **Enforcement default-ON** (unset = enforce, grandfathered events exempt); explicit `off` rolls back. |

Local development needs none of these: without `DATABASE_URL` the app uses
SQLite (`data/seat-invitation.db`, override with `DATABASE_PATH`).

## Scheduled job

`vercel.json` schedules one cron: `0 2 * * *` (daily, UTC) →
`/api/demo/reset`, which restores only the public demo event to its pristine
state (including its clearly-badged sample guests). The endpoint requires
the cron secret; unauthenticated calls are rejected.

## Database

- Neon Postgres (free tier) in production; SQLite locally. The same data
  layer serves both.
- No point-in-time recovery on the free tier: backups are logical —
  `npm run db:backup` / `npm run db:restore`.
- **Backup drill cadence (owner: Shady as operator, devops engineer
  maintains the procedure):** monthly, and before any flag flip or
  migration-heavy deploy — take a backup, restore it into a scratch
  database (never live), verify event/guest counts and that the
  demo + one real event read correctly, and record date + result.
  A backup that has never been restored is a hope, not a backup.
  First drill is owed and named in `docs/leftovers-audit.md`; no
  drill is claimed done until its record exists.
- Venue photos are stored as data URLs on the venue row; a storage switch
  point exists in the codebase if file storage is adopted later.

## After every deploy — verify live

1. Home page loads with the four persona doors (Weddings, Halls & Parties,
   Conferences, Companies) and the demo invitation below them.
2. Demo dashboard shows the expected counts and day count, in its five
   groups, with the host menu present.
3. Event creation page shows the starter templates; the wedding template
   defaults to one shared link for all guests.
4. The door loads at `/door?event=<id>` for the demo event and shows no AI
   assistant; the legacy `/checkin` URL redirects to `/door`.
5. No price or lock wall appears anywhere (access lock flag is off).
6. Confirm the deployed commit matches the pushed commit and CI is green.
7. `GET /api/health` answers `200 {"status":"ok","db":true}` (with the
   short deployed `commit` when the platform reports it); a `503`
   `degraded` answer means the database is unreachable — check Neon
   before anything else. Point any uptime monitor here.

Current release `3.0.0-beta.1`;
migrations `000`–`055` (next free `056`) apply additively at deploy.
The activated core (`TEAM_WORKSPACES`, `ORGANIZER_ACCOUNT_AUTHORITY`,
`LINK_LIFETIME_MODE`, `AGENT_TOOLS`, `AGENT_AUTOMATION`,
`AI_ORG_QUERY_PHRASING`) is default-ON with explicit-off rollback;
`ACCESS_LOCK_MODE` enforcing stages and `AUTH_BETTER_ENABLED` providers
stay off until their readiness chains verify; `PHOTO_OBJECT_STORAGE`
engages only with complete R2 config. Pricing is deferred (live amounts
are test amounts, lock OFF, no payment taken); MCP has no exposure; the
axe gate is manual-local (`npm run test:a11y`, 17/17 EN/AR 390 on
2026-12-28; no axe step is in `ci.yml` — exact pending diff in
`docs/ci-workflow-pending.md`, blocked on workflow-push permission —
not a CI gate). CI also runs a `pg-race` job
(real PostgreSQL 16 on the runner, throwaway TLS cluster) proving
the booking races the SQLite suite cannot; the workflow file lands
by browser upload (agents lack the Workflows permission).

Never create test data on the live database; use a local scratch database
for end-to-end checks.

## Monitoring & alerting

Owner: **Shady (operator)** receives alerts; the **devops engineer**
maintains this setup. Point a free-tier uptime monitor at
`GET /api/health` (5-minute interval, alert on non-200): it answers
liveness + database reachability with the short deployed commit, so
an alert says whether the app or the database is down and which
build is live. Structured logs remain the diagnostic record.
Sentry hook is wired but **OFF until Shady sets `SENTRY_DSN`** in
Vercel (free Developer plan, zero-dependency envelope sender,
scrubbed fields only); the uptime monitor likewise needs his
free-tier console setup. Both step lists: `docs/observability-setup.md`.
Until he replies done, health checks + structured logs are the
running minimum.

## Rollback

Redeploy the previous deployment from the Vercel dashboard
(Deployments → ⋯ → Redeploy), or push a revert commit to `main` and let
auto-deploy pick it up. Because migrations are additive, rolling back code
does not require rolling back data.
