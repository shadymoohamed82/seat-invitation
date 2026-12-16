# Backup + restore drill — proof, procedure, honest RTO/RPO

## The drill (repeatable, scratch-only)

```bash
npm run db:backup-drill
```

Creates two throwaway SQLite databases in a temp dir, migrates +
seeds the demo fixture into the first, dumps a backup
(`src/lib/backup.ts`: all `BACKUP_TABLES`, counts + SHA-256
checksum), restores into the second, verifies counts/checksum and
the event's presence, prints timings, deletes everything. It
**refuses to run when `DATABASE_URL` is set**, so it can never touch
the live Neon database, and it never puts test data on live.

Measured 2026-12-15 on the merged market-gaps2 tree (demo-size data,
46 tables incl. migration 039 `support_access_grants`, 137 rows,
54 KB backup): seed+migrate 1,239 ms, backup 4 ms,
**restore+verify 1,206 ms**, total 2,449 ms — `BACKUP DRILL: PASS`
(slice A alone at base `16cc2c0`: 45 tables, restore+verify 1,107 ms).
Restore correctness at larger/account shapes is covered by
`tests/backup.test.ts` and `tests/backup-wave5.test.ts` (incl. the
pg-mem round-trip and old-format files).

## Real backup / real restore (operator procedure)

```bash
# Backup (read-only; safe against live). File = database copy: store privately.
DATABASE_URL=<neon-url> npm run db:backup -- backups/<date>.json

# Restore into an EMPTY scratch/target database first, verify, then cut over.
DATABASE_PATH=scratch.db npm run db:restore -- backups/<date>.json
```

Restore refuses a target that already holds events (`--force`
overwrites — deliberate operator act only), verifies counts +
checksum, and fails loudly on mismatch. Known restore impacts
(documented in `src/lib/backup.ts`): the door credential HASH rides the events row, so a restored
event keeps its door link working — treat the file as a database copy; a pre-036 backup has no hash and restores fail-closed until the host creates a fresh door link;
sessions in an old backup revive if revoked after it was taken —
another reason backup files are treated like database copies.

Cadence: before every migration/deploy that changes schema, and
weekly once paying events exist. Storage: operator-held private
location (never the repo, never a public link). Automating off-site
storage needs a storage target decision — named as a leftover, not
silently assumed.

## Honest RTO / RPO

- **RPO (data loss window):** the age of the last backup file.
  With the cadence above that is up to ~1 week of changes in the
  worst case today; a pre-deploy backup makes it minutes around
  deploys. There is **no continuous replication/PITR in our
  procedure** — Neon's own free-tier history/restore window is a
  provider feature we have not drilled; do not claim it until a
  Neon-branch restore is actually tested.
- **RTO (time to recover):** restore+verify measured ~1.1 s at demo
  size; at real launch scale (thousands of guests) the JSON logical
  restore is still minutes, dominated by pointing `DATABASE_URL` at
  the restored database + redeploy + smoke-checking `/api/health`
  and one guest link. Budget **under an hour** operator time,
  honestly, including deciding that a restore is the right move.
- What this does NOT cover: Vercel account loss, Neon account loss
  with no recent backup file, or a backup file that was never taken.
  The drill proves the path works; the cadence is what makes it real.
