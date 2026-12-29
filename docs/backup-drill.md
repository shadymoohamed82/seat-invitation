# Backup + restore drill — proof, procedure, honest RTO/RPO

## The drill (repeatable, scratch-only)

```bash
npm run db:backup-drill                 # demo scale
npm run db:backup-drill -- --guests=10000   # stated scale
npm run db:backup-check -- backups/<file>.json [--max-age-hours=168]
```

Creates two throwaway SQLite databases in a temp dir, migrates +
seeds the demo fixture into the first, dumps a backup
(`src/lib/backup.ts`: all `BACKUP_TABLES`, counts + SHA-256
checksum), restores into the second, verifies counts/checksum and
the event's presence, prints timings, deletes everything. It
**refuses to run when `DATABASE_URL` is set**, so it can never touch
the live Neon database, and it never puts test data on live.

Re-measured 2026-12-29 (REC-7C, base `059f7cf`, local SQLite
scratch, `--guests=1000`, `DATABASE_URL` unset): 58 tables,
1,137 rows, 1,186,969 backup bytes (identical size to REC-6 —
deterministic fixture); seed+migrate 5,243 ms, backup 103 ms,
restore+verify 1,560 ms, total 6,906 ms, checksum verified,
0 mismatches — `BACKUP DRILL: PASS`. Same session, pg-mem
dialect emulator `--guests=1000`: 58 tables, 1,137 rows,
restore+verify 10,420 ms, verified — emulator CPU, not a
Postgres RTO. Neon instant-restore remains undrilled
(runbook below), staging PG proof still owed; neither number
is a Neon RTO.

Re-measured 2026-12-28 (recovery6 lane C, base `da2fd4d`, local
SQLite scratch, `--guests=1000`): 58 tables, 1,137 rows,
1,186,969 backup bytes; seed+migrate 3,792 ms, backup 278 ms,
restore+verify 3,918 ms, checksum verified, 0 mismatches —
`BACKUP DRILL: PASS`. Local path only; Neon instant-restore
remains undrilled (runbook below), staging PG proof still owed.

Measured 2026-12-15 (demo-size, 46 tables, 137 rows, 54 KB):
restore+verify 1,206 ms. Re-measured 2026-12-16 (hardening round 2
slice B, base `5ffa17e`, local SQLite scratch, machine under
parallel load — ranges, not best-case): demo 137 rows / 57 KB
restore+verify ~0.7–2.4 s across runs (95 ms in one unloaded run
on the base tree — load dominates at this size, so demo timing
proves the path, not a number); **+1,000 synthetic guests**
(1,137 rows, 0.94 MB): backup 53 ms, restore+verify 890 ms;
**+10,000 synthetic guests** (10,137 rows, 8.9 MB): backup
462–1,123 ms, **restore+verify 1,968–5,215 ms** (load-dependent;
~2 s in the least-loaded runs), total ~4.8–11.3 s —
`BACKUP DRILL: PASS` every run, checksum + counts verified.
Restore inserts are batched multi-row statements (900-param cap)
and verify sorts precomputed keys; before this slice restore was
one INSERT per row and verify re-stringified rows per comparison.
These are LOCAL SQLite numbers: live Neon restore adds network
round-trips per statement (batched, so ~rows/200 statements for
guests, not rows) plus migrate + redeploy + smoke checks.
Restore correctness at larger/account shapes is covered by
`tests/backup.test.ts`, `tests/backup-wave5.test.ts` and
`tests/backup-flags-hard2.test.ts` (incl. the pg-mem round-trip,
old-format files, counts/createdAt refusal, freshness codes).

`db:backup-check` closes the cadence-verification gap: it
re-verifies a backup file (checksum + counts + createdAt) and
reports its age as the RPO against a budget (default 168 h),
exit 1 when stale/invalid. It touches no database and sends
nothing; scheduling it is an operator decision (no automatic
sending, ever — a failing exit code is the alert surface).

## Postgres drill (maturity slice B)

```bash
npm run db:pg-backup-drill -- --guests=10000            # pg-mem mode
PG_DRILL_SOURCE_URL=postgres://u:p@localhost/seat_drill_src \
PG_DRILL_TARGET_URL=postgres://u:p@localhost/seat_drill_dst \
  npm run db:pg-backup-drill -- --guests=10000          # real PG mode
```

Same proof shape on the PG dialect: seed source, dump
(REPEATABLE READ snapshot), restore into a separate target,
verify counts/checksum/events. Real mode requires both URLs
loopback + scratch-named (`scripts/scratch-pg-guard.ts`, no
override) and distinct; with no drill URLs, a set `DATABASE_URL`
refuses the pg-mem run (in real mode the guarded drill URLs are
the only connection targets; `DATABASE_URL` is never read).
Query strings in drill/load/race Postgres URLs also refuse
(gate22 audit 2026-12-22): pg lets `?host=` override the URL
hostname, so a loopback-looking URL could otherwise connect
remote — the checked target must be the connected target.
Operator recovery sequence: `docs/recovery-runbook.md`.

Measured 2026-12-17 (maturity B; **no real Postgres was
available in the build environment** — loopback 5432 closed, no
pg binaries — so these are the two stores that were, stated
exactly): pg-mem dialect emulator, demo scale (53 tables, 137
rows): backup 70 ms, restore+verify 1,496 ms, verified;
+10,000 guests (10,137 rows, 6.0 MB): backup 662 ms,
restore+verify 46,030 ms, verified — emulator CPU, **not** a
Postgres RTO (pg-mem executes the restore's batched inserts
interpretively; quoting 46 s as PG restore time would be
fiction). Local SQLite scratch re-run same day, +10,000 guests
(10,137 rows, 9.2 MB): backup 815 ms, restore+verify 5,030 ms,
verified.

**Real-PG drill run 2026-12-17** (base `6f2f5d4`): a free,
local, loopback-only PostgreSQL 16.16 scratch cluster
(`initdb` under `/var/tmp`, port 55432, `listen_addresses`
127.0.0.1 only, shared_buffers 64 MB, fsync defaults — no
paid service, no production data, synthetic guests only).
Source `seat_drill_src_scratch` → target
`seat_drill_dst_scratch`, +10,000 synthetic guests:
53 tables, 10,137 rows, 6,050,786 backup bytes;
seed+migrate 3,887 ms, **backup 911 ms,
restore+verify 8,272 ms**, total 13,070 ms,
checksum verified, 0 mismatches, 10,000 guests in target —
`PG BACKUP DRILL: PASS (REAL Postgres …)`. Honest scope:
this is that Postgres on this shared-CPU machine; it proves
the real-PG dump/restore path end to end and gives a local
restore-time order of magnitude. It is **not** a Neon RTO
(network, branch provisioning, redeploy and smoke checks
add on top) and the Neon instant-restore drill below
remains undrilled.

## Real backup / real restore (operator procedure)

```bash
# Backup (read-only; safe against live). The operator supplies the
# connection string in their own shell — never commit it, never paste
# it into a report. File = database copy: store privately. It contains
# RAW guest invitation tokens + entry codes for LEGACY guests
# (migration 052 phase 1; derived guests store hashes only —
# docs/adr-guest-credential-derivation.md) beside hashed secrets.
DATABASE_URL=<operator-supplied> npm run db:backup -- backups/<date>.json
npm run db:backup-check -- backups/<date>.json   # checksum + age = RPO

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

## Neon preview-branch restore drill (operator runbook — NOT yet drilled)

Status at Transform5 (2026-12-21): **never run**. No Neon credentials
were used by the review; nothing below is proof until an operator runs
it and records the numbers in the table at the end. Neon facts
re-checked 2026-12-21 against Neon's own docs (Backups / Plans / CLI
branches pages): Free = 6-hour history window capped at 1 GB of change
history + 1 manual snapshot, 10 branches/project; instant restore
rewinds a root branch **in place** (same connection string, brief
connection drop, previous state kept in a backup branch); creating a
branch `--parent <RFC3339 timestamp>` gives the same point in time on
a **new** branch without touching the default branch. The drill uses
the branch form only — production is never restored in place to
"test" it.

Preconditions (operator = Shady or whoever holds the Neon account):
- Neon Console access to the production project; note the current
  branch count first (Free cap 10 — delete stale preview branches
  before, never the default/root branch).
- A known-good recent file backup (`db:backup` + `db:backup-check`
  green) taken the same day, so the drill itself is never the only
  copy. Take the 1 free manual snapshot too if it is unused.
- Pick the restore point inside the last 6 hours (Free window):
  e.g. 30 minutes ago, written in UTC RFC 3339 (`...Z`). A point
  older than the window must fail — that failure is also a result;
  record it, do not widen anything paid to make it pass.

Steps (Console or CLI — one path, record which):
1. Start the clock (T0). Console: project → Branches → New branch →
   parent = default branch, "Time" = the chosen timestamp, create
   compute endpoint, name it `restore-drill-YYYYMMDD-HHMM`.
   CLI equivalent (operator's own authenticated shell):
   `neon branches create --name restore-drill-YYYYMMDD-HHMM --parent <timestamp>Z`
   (add `--project-id <id>` if the CLI is not already scoped).
2. When the branch reports ready, record T1 (branch-ready time).
   Copy its connection string from the Console into the operator
   shell only — it is a credential; it never enters the repo, a
   report, or Vercel env. Production `DATABASE_URL` is NOT changed.
3. Verify read-only against the drill branch (any SQL client):
   `SELECT count(*) FROM events; SELECT count(*) FROM guests;`
   plus one known row check by id only (existence, never print
   tokens/entry codes/PIN hashes). Compare counts with production
   counts taken at the restore point's time (or accept the delta
   and explain it by writes after the point). Record T2
   (verified time) and the counts.
4. Optional app-level check: run the app locally against the drill
   branch (`DATABASE_URL=<drill-branch> npm run start` on a scratch
   port) and open `/api/health` + one guest link. Never point the
   live deployment at the drill branch. Record T3 if done.
5. Clean up the same day: delete the drill branch (Console →
   Branches → drill branch → Delete). Record T4. A forgotten drill
   branch is a full copy of production guest data sitting in the
   project — deleting it is part of the drill, not housekeeping.
6. If any step fails: stop, keep production untouched, record the
   exact error and step. Do not fall back to in-place instant
   restore on production to "make it work".

Measurement (fill in, then update the RTO/RPO section with real
numbers — until then RTO stays "under an hour, unmeasured on Neon"):

| Field | Value |
|---|---|
| Date / operator / path (Console or CLI) | |
| Restore point (UTC) + age at T0 | |
| T1 − T0 branch ready | |
| T2 − T0 verified (counts match?) | |
| T3 − T0 app health (if run) | |
| Branch deleted (T4) | |
| Errors / surprises | |

Reading the numbers honestly: RPO for a recent accident =
restore-point granularity inside the 6-hour window (near-zero data
loss if the point is chosen before the accident), but only for
accidents noticed within 6 hours; older than that, RPO is still the
file-backup age. RTO (Neon path) = T2 − T0 for data availability;
a real incident adds decision time + (for in-place restore) the
brief connection drop, or (for branch cutover) an env change +
redeploy on Vercel — measure that separately, never by drilling it
on production.

## Honest RTO / RPO

- **RPO (data loss window):** the age of the last backup file —
  now measurable per file with `db:backup-check`. With the cadence
  above that is up to ~1 week of changes in the worst case today;
  a pre-deploy backup makes it minutes around deploys.
- **PITR gap (named, not claimed):** Neon Free includes instant
  restore up to **6 hours** back (≤1 GB of change history) plus
  **1 manual snapshot** (Neon plans docs, checked 2026-12-16;
  Launch extends history to 7 days, Scale to 30, billed
  $0.20/GB-month — a paid decision for Shady, not assumed). That
  6-hour window would cap RPO far below the weekly file cadence
  for recent accidents (bad migration, accidental delete), but
  we have **never drilled a Neon instant restore**: the exact
  steps are now written above (branch-from-timestamp drill,
  re-checked against Neon docs 2026-12-21; in-place restore keeps
  the connection string, a drill branch gets its own), but how
  long it takes on this project is unknown until an operator runs
  it and fills in the measurement table. Do not claim PITR in any customer-facing
  copy until a scratch Neon project restore is drilled and timed
  the same way as above. It also does not replace the file
  backup: account loss, a >6 h-old accident, or history beyond
  1 GB of changes all fall back to the file. Taking the 1 free
  manual snapshot before schema migrations is a zero-cost
  operator step worth adopting alongside the file backup —
  named here, not yet in the runbook cadence.
- **RTO (time to recover):** restore+verify measured ~2 s at
  10,137 rows local in least-loaded runs (above); the JSON logical restore itself is
  not the long pole at launch scale — pointing `DATABASE_URL` at
  the restored database + redeploy + smoke-checking `/api/health`
  and one guest link dominate. Budget **under an hour** operator
  time, honestly, including deciding that a restore is the right
  move. Unmeasured: live Neon restore wall-clock (network +
  compute wake) — drill it on a scratch Neon project before
  quoting a tighter RTO.
- What this does NOT cover: Vercel account loss, Neon account loss
  with no recent backup file, or a backup file that was never taken.
  The drill proves the path works; the cadence is what makes it real.
