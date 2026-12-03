# Seat Invitation — Deployment (Vercel)

**Status: LIVE — https://seat-invitation.vercel.app**
Current production deployment (v2.16.2): `dpl_kMriPG3Zx5HN7x5VoPtSpttFarmb`
(READY, commit `dcf39958`, verified via the Vercel API 2026-12-03).
Team: **ShadyMohamed**
(`team_ZBz92yySjfNBVfyRYincM0HA`). Project: **seat-invitation**
(`prj_ArJqAxrbjMnAerqjXBURG12QFopj`), Next.js, Node 26.x.
Deployment protection (SSO) is **DISABLED** — the public demo URL
has no login wall.

> The old `DEPLOY.md` is a pointer to this file. The full deploy
> history (direct-upload era, live bugs found, per-round deployment
> ids) stays in `REPORT.md` and in the old `DEPLOY.md` history on
> GitHub — this file is the current state, not the archive.

## How deploys work now (since 2026-12-02 ~22:57 EET)

**Git auto-deploy is ON.** The Vercel project is linked to GitHub
`shadymoohamed82/seat-invitation` (verified via
`get_git_deployment_context`). Every push to `main` auto-deploys.
Push ONLY green code, via the snapshot-push procedure
(`/opt/hatch/connectors/github/references/snapshot-push.md`):
re-check the branch head and per-path sync bases before pushing,
never trust the sync record blindly. Sync record:
`~/workspace/seat-invitation.muse-github-snapshot-sync.json`.

**Do NOT use direct file uploads** unless auto-deploy fails. The
direct-upload era (v2.1–v2.5.1) existed because the GitHub route was
rate-limited (HTTP 429) and the repo was not linked; both are
resolved. The upload script (`scripts/deploy-upload.sh`) stays in
the repo as the fallback, not the default.

## Environment variables (Vercel project, production)

| Var | State | Notes |
|---|---|---|
| `DATABASE_URL` (+ `DATABASE_URL_UNPOOLED`) | Set (Neon, via Vercel Marketplace) | Pooled URL for the app. Never read the value; list names only. |
| `CRON_SECRET` | **SET** (2026-12-02, production, encrypted, id `bKH8jkGh2QlIYEFE`) | The daily demo-reset cron authenticates with it. **Do NOT touch it.** A 64-hex-char value; never share it. |
| `HOLD_MINUTES` | Optional, default 5 | Hold length in minutes. |
| `GEMINI_API_KEY` | **SET** (2026-12-03, v2.11.3, production, Secret — Shady pasted it himself in the dashboard; it never passed through chat) | Vision is live: model `gemini-3.5-flash-lite` (env-overridable via `GEMINI_MODEL`), proven live with a real hall-photo suggestion. **Do NOT touch it.** Where no key is set, Vision honestly 503s (`NO_KEY`). |

## Demo reset (daily cron)

`vercel.json` schedules `0 2 * * *` → `POST/GET /api/demo/reset`,
which restores ONLY the demo event (`demo-meridian-labs-annual-dinner`)
to pristine. Auth: `Authorization: Bearer <CRON_SECRET>` (the cron)
or the demo host secret in the JSON body (the dashboard button).
Verified live 2026-12-02: with the secret → 200, without → 401.

## Database (Neon free tier)

- $0, 100 CU-hours/month, 1 GB storage, compute scales to zero
  after 5 min idle. No PITR on the free tier — backups are the
  logical procedure in `ARCHITECTURE.md` (`npm run db:backup` /
  `db:restore`), not a Neon feature.
- Local dev uses SQLite (`data/seat-invitation.db`,
  `DATABASE_PATH` override). `DATABASE_URL` set → Postgres.

## After every deploy — verify live

1. Home `/`: 200, only the demo event listed.
2. `/api/events`: 200, demo only for an anonymous caller (0 guests, 120 seats; v2.13 privacy scoping — a signed-in account sees the demo + its own events).
3. `/api/demo/reset` without credentials: 401.
4. Full guest flow on a scratch event (create → import → hold →
   confirm + meal → check-in, 2nd scan same entry time), then
   **delete the scratch event** — no test data on the live DB
   (exact-ID cleanup rules in `src/lib/demo.ts` exist only for
   orphans whose secrets were lost; do not create new ones).
5. Check the deployment status in Vercel before reporting success,
   and confirm the deployed commit matches the code tested.

## Rollback

Redeploy the previous deployment in Vercel (Deployments → ⋯ →
Redeploy), or push a revert to `main` (auto-deploy picks it up).
Schema changes in this project are additive only, so a code rollback
never needs a data rollback.
