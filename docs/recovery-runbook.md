# Recovery runbook — database loss/corruption, step by step

Companion to `docs/backup-drill.md` (drill proof + measured
timings + honest RTO/RPO). This file is the operator sequence
for the bad day. Nothing here sends anything automatically;
every step is a deliberate operator act. Never touch
`CRON_SECRET` during recovery — it is unrelated to the database.

## Decide first (5 minutes, saves hours)

1. What actually broke? Check `/api/health` on the live site and
   the Vercel deployment state for the current head. A bad
   deploy is a rollback (previous READY deployment), not a
   database restore.
2. Is data wrong, or is the database unreachable? Unreachable
   Neon (status page, connection errors in logs) = wait/escalate,
   do not restore over a healthy database.
3. When did it break, and what is the newest good copy?
   - Accident within ~6 hours: Neon instant restore (free tier
     history window) may cap loss below the file cadence — but
     it has **never been drilled** (see backup-drill.md PITR
     gap). Treat it as unproven: branch first if the console
     offers it, verify, then cut over. Do not rewind in place
     blind.
   - Older, or account-level loss: the newest backup file.
     Verify it before trusting it:
     `npm run db:backup-check -- backups/<file>.json`
     (checksum + counts + age = your RPO, stated out loud).

## Restore into scratch first — always

Never restore directly over the production database. The file
backup restores into an empty target and refuses a target that
already holds events (`--force` is a deliberate overwrite, last
resort only).

```bash
# 1. Fresh scratch target (Neon branch/project, or local file).
# 2. Restore + verify (counts + checksum verified by the script;
#    a mismatch exits non-zero — stop and investigate).
DATABASE_URL=<scratch-target-url> npm run db:restore -- backups/<file>.json
#    or locally: DATABASE_PATH=<scratch>.db npm run db:restore -- backups/<file>.json

# 3. Smoke the restored copy before any cutover:
#    - event count and one known event's guest count match the
#      backup file's counts;
#    - one guest link and the door link for a known event open
#      (door credential hash rides the events row, so the door
#      link survives a restore; a pre-036 backup has no hash and
#      the host must create a fresh door link);
#    - sessions from an old backup revive if revoked after it was
#      taken — expect hosts may need to sign in again / revoke.
```

The PG drill (`npm run db:pg-backup-drill`, real mode against
loopback scratch databases) rehearses exactly this sequence;
run it before the first real recovery if time allows.

## Cut over

1. Point the Vercel `DATABASE_URL` at the restored database —
   the **pooled** endpoint (`-pooler` hostname, see
   `docs/connection-budget.md`); a direct endpoint under event
   load is connection exhaustion.
2. Redeploy (env change alone does not move running instances)
   and wait for the deployment to reach READY for that commit.
3. Smoke live, read-only: `/api/health`, landing, demo event,
   one real guest link, dashboard for one event. Create no test
   data on live.
4. Tell affected hosts plainly what window of changes was lost
   (the RPO from the backup-check age) — RSVPs/bookings/check-ins
   after the backup moment are gone unless Neon history covered
   them; door outboxes on team devices re-sync on reconnect and
   may re-deliver check-ins (idempotent by operation id).

## After

- Take a fresh backup immediately (`npm run db:backup`, store
  privately — the file is a database copy) and verify it with
  `db:backup-check`.
- Write down: cause, window lost, which copy was used, timings.
  Update `docs/backup-drill.md` if the real RTO differed from
  the drilled one.
- If the cause was a migration/deploy: the pre-deploy backup
  cadence is what bounds the next one — check it actually ran.

## What this does not cover

Vercel or Neon account loss with no recent backup file; a backup
file that was never taken; secrets rotation (separate procedure,
`CRON_SECRET` untouched here). The drill proves the path; the
cadence (weekly + before every schema deploy) is what makes it
real.
