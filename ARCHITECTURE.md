# Architecture

**Current state:** v2.7 (architecture round, safe fixes + proposals) — GitHub
head `4b25de81` was v2.6.1; this round's head is recorded in `CHANGELOG.md`.
Tests: 544 at v2.6.1 → 588 at v2.7 (44 new). Live:
https://seat-invitation.vercel.app (git auto-deploy ON).

This file is the current architecture, not the history. The history lives
in `REPORT.md` (§v1.1 → §v2.7). The four big changes that are NOT in this
file's "current" picture are **proposals awaiting Shady's approval** in
`~/workspace/research_notes/architecture-round-20261203/proposals/`:
async data layer, host accounts + auth, distributed rate limiting,
formal migrations. Nothing in this file assumes they were approved.

## The system in one paragraph

Next.js 15 (App Router) + React 19, no ORM. One booking engine books
anything reserved on a map (seat, table, row); the first interface is a
cinematic invitation where each guest picks their seat in seconds. The
data layer is one synchronous repository (`src/lib/db.ts`:
`getDb().prepare(sql).run/get/all`, `withTransaction`) over two stores:
local `node:sqlite` (`DatabaseSync`) when `DATABASE_URL` is unset, and
production Postgres (Neon, via the raw `pg` Pool) reached through the
synchronous bridge in `src/lib/pg-bridge.ts` (worker thread +
`Atomics.wait`). Booking correctness comes from conditional UPDATEs +
the UNIQUE constraint on `bookings.seat_id`, not from the transaction
alone. Live updates are 3-second polling, not realtime, by decision.
Bilingual EN+AR throughout, mobile-first, light/fast (see REPORT.md
for measured First Load JS per round).

## Layout of the code

| Area | Where | Notes |
|---|---|---|
| Data layer | `src/lib/db.ts`, `src/lib/pg-bridge.ts` | Sync interface; SQLite dialect translated to Postgres (`?` → `$n`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`). **Known limit:** the bridge serialises DB work per instance — see the async proposal. |
| Booking engine | `src/lib/booking.ts` | hold (5-min server-timed) → confirm + meal in one transaction; VIP assign, swap, suggestions, seat/meal change. All rules server-side. |
| Events / guests / check-in | `src/lib/events.ts`, `src/lib/guests.ts`, `src/lib/checkin.ts` | Event CRUD + settings, guest import/approve/remove, QR check-in (idempotent scans, offline outbox). |
| Host access | `src/lib/host-auth.ts`, `src/lib/host-recovery.ts` | Per-event 256-bit secret link (SHA-256 stored), recovery code, one named deputy. No accounts yet — see the auth proposal. Demo event is open in explore mode. |
| Hall geometry | `src/lib/layout.ts`, `src/lib/custom-venue.ts`, `src/lib/parse-venue.ts` | Single source of truth + `checkLayout` gate: a failing layout is never drawn or stored. Five hall types + custom-venue generator. |
| Seating rules | `src/lib/seating-rules.ts`, `src/lib/keep-apart.ts` | Graded rules (must_together / prefer_near / must_apart / vip_near_stage); must_apart is enforced via keep_apart on every seating path. |
| Control dial | `src/lib/hold-requests.ts`, `events.pick_mode` | `instant` (default) or `approval` — approval mode queues seat picks for the host. |
| Errors | `src/lib/error-codes.ts`, `src/lib/api.ts` | ONE registry; every API error returns `{ error, code }`. Frontend translates CODES, never English strings. |
| Logging / audit | `src/lib/logger.ts`, `src/lib/audit.ts` | Structured JSON logs (one line per event); `audit_log` rows for sensitive ops, host-readable at `GET /api/events/[id]/audit`. |
| Rate limiting | `src/lib/rate-limit.ts` | Shared DB table `rate_limit_hits` (v2.5); presets booking / checkin / import / read. **Audit findings + atomic-counter proposal:** see the rate-limiting proposal — `read` is unused on GETs, there is no `auth` preset, and the check is prune→count→insert (off by 1–2 at the boundary). |
| Backup | `src/lib/backup.ts`, `scripts/backup.ts`, `scripts/restore.ts` | Logical JSON dump + checksum; restore into a scratch DB with verification. Neon free tier has no PITR — this is the procedure instead. |
| Vision | `src/lib/vision.ts`, `src/lib/vision-gemini.ts` | Pluggable; honestly 503s with `NO_KEY` until `GEMINI_API_KEY` is set. Never faked. |

## API error codes

`src/lib/error-codes.ts` is the only place a code is defined. A code is
stable once shipped — never rename one. Booking codes (`SEAT_HELD`,
`PARTY_SHORTFALL`, `NOT_APPROVED`, `FROZEN`, `KEEP_APART`,
`ACCESSIBLE_HELD`, `HOLD_PENDING`, …), door codes (`WRONG_PIN`,
`NOT_CONFIRMED`), link codes (`GENERAL_CLOSED`, `EVENT_FULL`),
tombstones (`EVENT_DELETED`, `GUEST_REMOVED`), generic
(`VALIDATION_FAILED`, `NOT_FOUND`, `FORBIDDEN`, `RATE_LIMITED`,
`INTERNAL_ERROR`). Contract tests: `tests/api-contract.test.ts`.

## Auth model (current — secret links, not accounts)

- Host: per-event secret link (256-bit, hashed). Deputy: one named
  person, own revocable secret, cannot manage deputies / recover /
  regenerate the host secret. Recovery code: 12 chars, hashed, shown
  once at creation; using it provisions a fresh host secret.
- Door: the entry code IS the credential (unguessable, unique,
  rate-limited, event-scoped). Door PIN (optional, hashed) gates the
  check-in page. The offline outbox carries no host secret by design.
- Guest: invitation token, scoped to one guest.
- Roles today: host / deputy / door / guest. The RBAC matrix for
  accounts (proposal 2) builds on this — it does not replace the
  secret-link path, which stays as the claim mechanism.
- Migration path (hard constraint): existing events never break. A
  host with only a secret link or recovery code must be able to claim
  their event into an account when accounts land.

## Rate limiting (current)

Shared DB counters (`rate_limit_hits`), sliding window, 429 +
`Retry-After`. Presets: booking 20/min, check-in 60/min, import
10/min, read 120/min. Every mutation route is limited. Known gaps
(audit, 2026-12-03): the `read` preset is never applied to GET routes,
auth endpoints borrow other buckets, the check is three statements
(not atomic), and the in-memory fallback fails open per instance when
the DB is down. The fix is proposal 3 (Postgres atomic counters) —
not implemented in this round.

## Migrations (current — startup DDL, not a formal system)

Schema is `SCHEMA` + `migrateColumns()` in `src/lib/db.ts`, run on
first database open (i.e. inside the request path), plus the demo seed
and scratch cleanup from `src/instrumentation.ts` on cold start. It
works and is idempotent, but it has no versioning, no rollback, and
no record of what ran. The formal system is proposal 4 — not
implemented in this round. **Rule until then:** new schema is additive
only (new tables / nullable columns); nothing renames or drops a
column; the last startup-DDL additions in this round were
`audit_log`, `seating_rules`, `seat_hold_requests` and the three
`events` columns (`pick_mode`, `approval_expectation`,
`general_link_opens`).

## Monitoring (decision, recorded)

Built-in structured logging ships (`src/lib/logger.ts`). Sentry was
re-verified 2026-12-03: Developer plan $0, 1 user, 5,000 errors/month,
events dropped past quota, no pay-as-you-go — it fits on paper. It is
NOT wired: no Sentry account or DSN exists, and `@sentry/nextjs` is a
new dependency that needs Shady's approval (he creates the account).
The wiring is a one-file change when that happens: install the SDK,
set `SENTRY_DSN`, forward from `logError` in `logger.ts`. Nothing in
the code invents a DSN or an account.

## Backup + restore (procedure)

`npm run db:backup` dumps every table to JSON with row counts + a
SHA-256 checksum; `npm run db:restore` restores into a scratch
database (refuses a target that already holds events, unless
`--force`) and verifies counts + checksum. Tested by
`tests/backup.test.ts` and by CI's backup/restore smoke step. Run a
backup before any migration. Backup files contain hashes, never raw
secrets — treat them like a database copy.

## What is deliberately NOT in the architecture

Automatic sending, payments, rooms (multi-room), drag-to-move,
realtime/websockets, subscriptions, music, template library,
post-event value, vision live proof (no key), video. Each is out by
Shady's decision; they are recorded as future recommendations only,
not built quietly inside another feature.

## Known limitations (honest)

- The sync pg bridge serialises DB work per serverless instance
  (proposal 1). Measured ceiling: see the load-test report in
  `REPORT.md` §v2.7 (local production build only — live load tests
  are bound to an isolated environment).
- `pg-mem` is not proof of live Postgres (known gaps: `listEvents` /
  `suggestSeating` alias selects, triggers, locking, transaction
  isolation). Live proof needs a scratch Neon branch / staging.
- Real-camera QR, real mid-range phone, and live 3D rendering are
  verified only by Shady on his phone — the VM's Chromium cannot
  reach the live site.
- A dance-floor clearing does not survive a Settings "Reset" of the
  hall spec (the reset regenerates from the drawn tables, which have
  2 fewer tables — the floor still fits, the count changes). The host
  re-picks the clearing on the review screen.
- `tablesToSpec` round-trips drawn tables, not the requested spec.
