# Seat Invitation — Deployment Plan (Vercel)

**This file is a pointer.** The current deployment document is
[`DEPLOYMENT.md`](./DEPLOYMENT.md) (live URL, git auto-deploy,
environment variables, demo-reset cron, post-deploy verification).
The history in this file's earlier revisions (the direct-upload era,
per-round deployment ids, live bugs found) is preserved in GitHub
history and in `REPORT.md` — read those for the archive, not for
the current state.

Two stale claims this file used to carry, now corrected in
`DEPLOYMENT.md`:

- **`CRON_SECRET` is not set** — wrong since 2026-12-02 ~22:45 EET.
  It IS set on the Vercel project (production, encrypted) and the
  daily demo-reset cron authenticates with it (verified live: with
  the secret → 200, without → 401). Do NOT touch it.
- **Git is not linked / auto-deploy needs a dashboard click** — wrong
  since 2026-12-02 ~22:57 EET. The project IS linked to GitHub
  `shadymoohamed82/seat-invitation` and git auto-deploy IS on.
  Push ONLY green code via snapshot-push; do NOT use direct file
  uploads unless auto-deploy fails.
