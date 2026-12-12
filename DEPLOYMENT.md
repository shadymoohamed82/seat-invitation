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

  Migrations are versioned SQL files in `migrations/` (000–022), additive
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
- Venue photos are stored as data URLs on the venue row; a storage switch
  point exists in the codebase if file storage is adopted later.

## After every deploy — verify live

1. Home page loads and the demo invitation renders.
2. Demo dashboard shows the expected counts and day count.
3. Event creation page shows the starter templates.
4. Door check-in page loads for the demo event and shows no AI assistant.
5. Confirm the deployed commit matches the pushed commit and CI is green.

Never create test data on the live database; use a local scratch database
for end-to-end checks.

## Rollback

Redeploy the previous deployment from the Vercel dashboard
(Deployments → ⋯ → Redeploy), or push a revert commit to `main` and let
auto-deploy pick it up. Because migrations are additive, rolling back code
does not require rolling back data.
