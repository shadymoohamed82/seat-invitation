# Architecture

**Current state:** release `3.0.0-beta.1` (final-head CI + live health are the proof, recorded at push), live at
https://seat-invitation.vercel.app (git auto-deploy ON); migrations
`000`–`055` (next free `056`). Seat Invitation is an Event Management & Operations
Platform (organizer + guest + venue + operations team; individuals
with personal occasions beside companies, organizers and venues;
self-serve). Account authority + team workspaces ship default-ON
(`ORGANIZER_ACCOUNT_AUTHORITY`, `TEAM_WORKSPACES` unset = on;
explicit `off`/`0`/`false` rolls back); link-lifetime enforcement
(`LINK_LIFETIME_MODE`), AI phrasing (`AI_ORG_QUERY_PHRASING`) and the
deterministic agent-tools core (`AGENT_TOOLS`) also ship default-ON
with the same explicit rollback. Automation (`AGENT_AUTOMATION`) is default-ON, rule-gated, explicit-off
rollback. Still OFF: `ACCESS_LOCK_MODE`
enforcing stages, `AUTH_BETTER_ENABLED` providers,
and `PHOTO_OBJECT_STORAGE` until its R2 config is
complete; `SENTRY_DSN` unset, deferred by Shady until development
finishes.

RSVP is settled case-based: instant confirmation by default, an approval
queue only as an organizer opt-in (general link with limited capacity,
controlled lists, VIP/paid entry, or a couple wanting review);
named/private-link guests are always instant. The door PIN travels only
in the `x-door-pin` header — the query-string fallback is removed. Email
is fail-closed with no sender configured (no domain/sender decision yet,
no email journey claimed). Webhook delivery fails closed when
`WEBHOOK_MASTER_KEY` is unset, short or whitespace-only; whether it is set in production
was not verified in this docs pass, so no live webhook delivery is
claimed. MCP has no exposure: no endpoint or transport, every
`tools/call` refused. The axe accessibility gate is manual-local only
(`npm run test:a11y`, 17/17 EN/AR 390 on 2026-12-28 incl. door
runtime + organizer room); no axe step is in `ci.yml` — the exact
pending workflow diff is `docs/ci-workflow-pending.md`, blocked on
workflow-push permission — so it is not a CI gate and no CI claim
is made. Guest-token HIGH is narrowed, not closed
(migration 052 derivation; legacy plaintext rows/backups and the
operator backfill/soak/contract/backup rotation remain, gated by
the counts-only `scripts/backfill-guest-credentials.ts --check`). Studio publish
is idempotent by migration 054 (`054-studio-create-operation.sql`): the
device draft carries a draftId, the server stores only an account-scoped
hash of it, and a retry replays the same occasion instead of minting a
duplicate. A silent-failure sweep (48 files, finishing lanes) made
load/save failures surface honestly instead of reading as empty or
saved; that finishing accumulation was pushed 2026-12-25 as
`1911fa57fe84` (historical); REC-1..7 landed live through
`8b2432bcd400` (CI #526 literal success, 2026-12-29; current
head/CI/live truth: board, CI run record, /api/health).
Authoritative status: `docs/STATUS.md`; ranked beta blockers:
`docs/beta-readiness.md`.

Current reality (live head; flag-off surfaces marked):

- **Two public entrances** — "I'm celebrating" / "I'm organizing for
  others" on the landing (worlds linked by name in the footer:
  weddings, companies, conferences, halls), each world separated
  with its own vocabulary and templates.
- **Occasion defaults are persona-true** — wedding/engagement/katb
  kitab/henna/birthday/graduation/baby shower default to
  confirmation-only (one shared link, no hall, no meals, no QR); hall
  view + 3D, seating, meals, QR and private per-guest links are
  independent opt-ins. Ten built-in starters in
  `src/features/templates/templates.ts` (`BUILTIN_TEMPLATE_KEYS`).
- **My halls** — versioned, owner-scoped hall assets with setups and past
  nights (`src/features/halls/`, migration `028-my-halls.sql`).
- **One door runtime** at `/door?event=<id>` (`src/app/door/page.tsx`);
  the legacy `/checkin` route only redirects there
  (`src/app/checkin/page.tsx`). There is no separate check-in page.
- **Occasion rooms + host menu** — Home · Guests & replies ·
  Invitation · Night (`src/components/dashboard/dashboardPlaces.ts`;
  Night only when hall/door/meals exist, settings dissolved into the
  rooms) and a fixed host menu (`src/components/host-menu/HostMenu.tsx`).
- **Guest filter/search/bulk + paste-and-organize**
  (`src/features/guests/bulk.ts`, `src/lib/shared/guest-filter.ts`,
  `src/lib/shared/paste-organize.ts`).
- **Access lock built, flag OFF** — `ACCESS_LOCK_MODE` defaults off
  (`src/lib/shared/access-mode.ts`); the live product has no price or lock
  walls. Enforcing any stage is forbidden until the grandfather backfill
  has run and the operator passkey gate verifies.
- **Feature modules** behind `index.ts` boundaries under `src/features/`
  (access, ai, ai-assistant, auth, checkin, demo-samples, door,
  door-rush, events, guests, halls, host-calm, organizer, seating,
  team, templates, wedding-film, account-data, invitation-design);
  migrations run `000`–`055` (043 separate halls, 044 agent tasks,
  045 automation outbox, 046 tables.straight venue geometry,
  047 scale indexes, 048 event design revisions, 049 automation inbox,
  050 webhook delivery, 051 reminder default triggers,
  052 guest credential derivation,
  053 guest import operation key,
  054 studio create operation key — studio publish idempotency: the
  device draft's draftId is stored only as an account-scoped hash on
  the event row, so a retry replays the same occasion, never a
  duplicate; 055 tombstone event indexes — deleted_guests /
  deleted_event_invites by event_id for undo, event delete, erasure). The boundary gate is
  AST-based (`scripts/check-feature-boundaries.mjs`, TypeScript
  compiler API; rules R0–R7 in its header) with 11 registered legacy
  re-export shims as recorded exceptions — inventory and deletion
  triggers in the checker's `LEGACY_SHIMS` registry and
  `docs/feature-boundary-audit.md`.
- **Booking races are proven on real Postgres**, not only SQLite:
  `npm run test:pg-race` (`scripts/pg-race-booking.ts`, localhost
  only) runs in CI as the `pg-race` job against a throwaway
  PostgreSQL 16 TLS cluster; any inconsistent final state fails the
  build. SQLite serialises writers and pg-mem has no row locking,
  so neither can prove these races.
- **Account-based organizer authority, default ON** —
  `ORGANIZER_ACCOUNT_AUTHORITY` (`src/lib/shared/account-authority-mode.ts`):
  unset = organizer account + team roles are the only organizer
  authority, anonymous creation refused, no new host
  secret/recovery/helper secret is issued, legacy secrets retire
  when the event is saved into an account; explicit off/0/false =
  legacy rollback. Guest links and
  the door credential are separate and stay. Identity layers and the
  operator surface: `docs/account-model.md`.
- **Operator platform admin** — aggregate-only overview
  (`GET /api/operator/overview`, demo excluded, no guest data, view
  audit-logged) beside passes/ledger/activation/search.
- **Ceremony worlds + identity** — eleven distinct occasion worlds
  (`src/lib/shared/occasion-worlds.ts`,
  `src/components/invite/OccasionCeremony.tsx`); wedding seal
  tap-to-enter (`WeddingCeremony.tsx`, couple initials; the brand
  monogram seal stays removed). One Arch-in-the-Night identity
  system (`src/app/identity.css`) across landing/organizer/gallery/
  editor/invitation/door, Winter Arch as its Christmas edition
  (`src/components/design/ChristmasEdition.tsx`, design id
  `winter-arch`); nameless teddy assistant, always-present and
  draggable (`src/components/mascot/SeatMascot.tsx`).
- **Visual system, three CSS layers** — `tokens.css` is the one
  token source (primitives, semantic roles, per-world 60-30-10
  palettes, brass ≤3% material, spacing/motion/radius/elevation
  scales, alpha primitives); `globals.css` + `identity.css` are
  rule layers with no variable definitions and no raw hex
  (test-pinned). Orphan rules for deleted surfaces were pruned
  2026-12-22 (cohesion slice). Every forwarded-link share card
  spreads the one `publicShareMetadata` helper in
  `src/lib/shared/seo.ts`; first-load JS budgets
  (`scripts/bundle-budgets.json`, incl. `/pricing`) gate CI
  after build.
- **Editor + lifecycle** — numbered section editor beside live
  preview, tap-to-type edit-in-place, post-event thank-you/keepsake
  on the same link, storage quota guard
  (`docs/storage-quota-lifecycle.md`), duplicate carries ceremony.
- **3D / AI / permissions** — eye-level 3D from door and seat
  (`src/components/hall3d/`), stylized-faithful not photo-accurate;
  AI assistant as ask/write/do in the organizer journey
  (`src/features/ai/`, `src/features/ai-assistant/`), host approves,
  nothing sent automatically; team permission holes closed and
  proven (viewer cannot download guest data/entry codes, removed
  member loses access immediately), team workspaces default-ON
  (`TEAM_WORKSPACES` unset = on; explicit off rolls back).
- **Account data** — owner export + operator-queued erasure +
  support break-glass (`src/features/account-data/`, migrations
  038–039, `docs/account-data-erasure.md`); hot-path/FK indexes
  (migrations 040–042); query load proven down with numbers
  (approvals 5,318→≤12, invite 149→≤16, ceremony2 record).
- **Agentic layer, deterministic core default-ON** — deny-by-default tool registry,
  human approval bound to exact input for sensitive operations,
  tenant isolation, idempotency, audit hashes, durable task
  persistence (migration 044), deterministic event/seating
  analytics, event-driven automation core + durable outbox
  (migration 045; `AGENT_AUTOMATION` default-ON, rule-gated,
  explicit-off rollback; prepared reminders/drafts wait for the
  organizer's approval, nothing is sent automatically) (`docs/agentic-tools.md`,
  `docs/analytics-intelligence.md`,
  `docs/agent-automation-events.md`); proposer/approval/analytics
  routes answer 404 while `AGENT_TOOLS` is explicitly off, and agents never
  bypass business rules or permissions. MCP is preparation only:
  manifest + pure protocol handler, no endpoint/transport, every
  `tools/call` refused (`docs/mcp-server.md`). SEO/AEO/GEO,
  solution + Egyptian local pages and privacy-safe growth
  measurement: `docs/seo-aeo-geo.md`, `docs/growth-measurement.md`.
- **Health** — `GET /api/health` (`src/lib/health.ts`): liveness + DB
  reachability boolean, short deployed commit when well-formed,
  200/503, no-store, memory-first rate limit so it answers during a
  database outage. Documented in the OpenAPI contract.
- **Operational metrics** — `GET /api/operator/metrics`
  (`src/lib/metrics.ts`, operator-gated, counts only): per-instance
  uptime, structured-log/error counters and health-probe latency
  buckets since instance start; labels sanitised and
  cardinality-capped, reset on deploy, nothing sent anywhere.
  Alerting activation (Sentry DSN, uptime monitor) stays deferred
  by Shady; thresholds/runbook prepared in
  `docs/observability-setup.md` §3.

> **Historical sections below.** The detailed sections that follow were
> written for v2.28 + Phase 2 §1 (2026-12-05, head `dea41400`) and are
> kept as the record of those decisions. Where they describe old states
> (a separate check-in page, pre-division dashboard, pre-module file
> layout, old test tallies), the current-reality list above wins. The
> full history lives in `REPORT.md` and `CHANGELOG.md`.

## The system in one paragraph

Next.js 15 (App Router) + React 19, no ORM. One booking engine books
anything reserved on a map (seat, table, row); the first interface is a
cinematic invitation where each guest picks their seat in seconds. The
data layer is one async repository (`src/lib/db.ts`:
`(await getDb()).prepare(sql).run/get/all`, `await withTransaction`)
over two stores: local `node:sqlite` (`DatabaseSync`) when
`DATABASE_URL` is unset, and production Postgres (Neon, via a real
`pg` Pool, `max: 2` per serverless instance) reached directly — the
sync bridge (`src/lib/pg-bridge.ts`, worker thread + `Atomics.wait`)
was deleted in v2.10 after the async path proved itself (tests +
real-Postgres proof + bridge-vs-async benchmark; see REPORT.md
§v2.10). Transactions use `AsyncLocalStorage` (one tx per async
context); SQLite transactions are serialised by a promise-chain
mutex. Booking correctness comes from conditional UPDATEs + the
UNIQUE constraint on `bookings.seat_id`, not from the transaction
alone. Live updates are 3-second polling, not realtime, by decision.
**Rule learned in v2.10:** every statement call inside a
transaction MUST be awaited — a floating `.run()` fires its query
concurrently on the transaction's single pg client (pg deprecates
this, pg 9 throws), swallows its own error, and lets COMMIT race
it; SQLite hides the bug (sync execution). Guard:
`npm run check:floating-promises`.
Bilingual EN+AR throughout, mobile-first, light/fast (see REPORT.md
for measured First Load JS per round).

## Layout of the code

| Area | Where | Notes |
|---|---|---|
| Data layer | `src/lib/db.ts`, `src/lib/migrations.ts` | Async interface; SQLite dialect translated to Postgres (`?` → `$n`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`). Schema comes from versioned migrations (`migrations/`, see below) — `getDb()` fails fast on an unmigrated database instead of creating schema. Pg via a real `pg` Pool (`max: 2`); SQLite via `DatabaseSync` with `busy_timeout` set before `journal_mode = WAL` (see REPORT.md §v2.10 for why the order matters). |
| Booking engine | `src/lib/booking.ts` | hold (5-min server-timed) → confirm + meal in one transaction; VIP assign, swap, suggestions, seat/meal change. All rules server-side. |
| Events / guests / check-in | `src/features/events`, `src/features/guests`, `src/features/checkin`, `src/features/door` | Event CRUD + settings, guest import/approve/remove, QR check-in (idempotent scans, offline outbox). |
| Host access | `src/lib/host-auth.ts`, `src/lib/host-recovery.ts`, `src/lib/host-accounts.ts`, `src/lib/auth-middleware.ts` | Per-event 256-bit management link (SHA-256 stored), recovery code, one named helper — PLUS optional host accounts (v2.11, migration 001): scrypt passwords, opaque DB sessions (30-day, sliding), httpOnly cookie + double-submit CSRF, RBAC matrix (`EVENT_PERMISSIONS`). Accounts are additive: saving an event into an account never retires the management link, recovery code or helper. Demo event is open in explore mode. |
| Hall geometry | `src/lib/layout.ts`, `src/lib/custom-venue.ts`, `src/lib/parse-venue.ts` | Single source of truth + `checkLayout` gate: a failing layout is never drawn or stored. Five hall types + custom-venue generator. |
| Seating rules | `src/lib/seating-rules.ts`, `src/lib/keep-apart.ts` | Graded rules (must_together / prefer_near / must_apart / vip_near_stage); must_apart is enforced via keep_apart on every seating path. |
| Control dial | `src/lib/hold-requests.ts`, `events.pick_mode` | `instant` (default) or `approval` — approval mode queues seat picks for the host. |
| Errors | `src/lib/error-codes.ts`, `src/lib/api.ts` | ONE registry; every API error returns `{ error, code }`. Frontend translates CODES, never English strings. |
| Logging / audit | `src/lib/logger.ts`, `src/lib/audit.ts` | Structured JSON logs (one line per event); `audit_log` rows for sensitive ops, host-readable at `GET /api/events/[id]/audit`. |
| Rate limiting | `src/lib/rate-limit.ts`, `src/lib/api.ts` | Postgres atomic counters (`rate_limit_counters`, BIGINT `window_start`, v2.9/004); presets booking / checkin / import / read / auth / authEvent / doorPin (S-8) / resendEvent (S-9). Key format `{preset}:{scope}:{identity}`; the identity is `account:<id>` when a valid session cookie is present, otherwise the client IP (v2.11). Login + password-reset also have a per-email `authEvent` bucket (5/min, SHA-256 keyed). |
| Backup | `src/lib/backup.ts`, `scripts/backup.ts`, `scripts/restore.ts` | Logical JSON dump + checksum; restore into a scratch DB with verification. Neon free tier has no PITR — this is the procedure instead. |
| Vision | `src/features/seating/vision.ts`, `src/lib/shared/vision-gemini.ts` | Pluggable; `GEMINI_API_KEY` IS set on Vercel production (v2.11.3 — Shady's own key, pasted by him; model `gemini-3.5-flash-lite`, live-proven with a real 7-table suggestion). Where no key is set it honestly 503s with `NO_KEY`. Never faked. |

## API error codes

`src/lib/error-codes.ts` is the only place a code is defined. A code is
stable once shipped — never rename one. Booking codes (`SEAT_HELD`,
`PARTY_SHORTFALL`, `NOT_APPROVED`, `FROZEN`, `KEEP_APART`,
`ACCESSIBLE_HELD`, `HOLD_PENDING`, …), door codes (`WRONG_PIN`,
`NOT_CONFIRMED`), link codes (`GENERAL_CLOSED`, `EVENT_FULL`),
tombstones (`EVENT_DELETED`, `GUEST_REMOVED`), generic
(`VALIDATION_FAILED`, `NOT_FOUND`, `FORBIDDEN`, `RATE_LIMITED`,
`INTERNAL_ERROR`). Contract tests: `tests/api-contract.test.ts`.

## Auth model (current — account-based organizer; default ON)

Current model: organizer access is account-based — one account, all
their events, team members on independent accounts with per-member
permissions. **No secret management link is a permission mechanism** in
this model, and there is no parallel authority or standing back
door. Enforcement lives behind `ORGANIZER_ACCOUNT_AUTHORITY`
(`src/lib/shared/account-authority-mode.ts`) and ships **default-ON**
(unset = on; explicit `off`/`0`/`false` = legacy rollback): a legacy
UNOWNED event is still reached by its per-event secret until it is
saved into an account
(exchanged once into an HttpOnly cookie, see `SECURITY.md`); account + team
roles are the only organizer authority, no new host
secret/recovery/helper secret is issued, and legacy secrets retire
when the event is saved into an account, in one transaction. Guest invitation links and the door
credential are separate and stay in both models.

> **HISTORICAL (v2.11, superseded):** the bullets immediately below
> describe the retired management-link product in their original
> present tense. They are NOT current behaviour: accounts are the
> organizer authority (default-on above), saving into an account
> retires the legacy secret/recovery/helper, and no management link
> is a current permission mechanism. Kept only as the migration
> record for legacy unowned events.

- Host: per-event management link (256-bit, hashed) OR an account that
  owns the event. Helper: one named person, own revocable secret,
  cannot manage helpers / recover / regenerate the host secret /
  delete the event / read the audit trail (the last two are v2.11
  tightenings). Recovery code: 12 chars, hashed, shown once at
  creation; using it provisions a fresh host secret.
- Accounts (optional, never mandatory): email + scrypt password;
  opaque sessions (30-day, sliding), httpOnly `si_session` cookie
  + double-submit CSRF (`si_csrf` cookie + `x-csrf-token` header,
  enforced only for cookie-auth mutations). Password reset is the
  no-email bridge: a 12-char code shown once at registration,
  single-use, revokes all sessions. Saving ties an event to an
  account (proof: management link or recovery code; atomic conditional
  UPDATE; the demo can never be saved into an account) and never retires the
  management link, recovery code or helper.
- RBAC matrix (`EVENT_PERMISSIONS` in `auth-middleware.ts`):
  view/manage/settings: host + helper; deleteEvent/manageDeputy/
  regenerateSecret/viewAudit: host only. CSRF is enforced only
  when the session cookie is the sole credential.
- Door: the entry code IS the credential (unguessable, unique,
  rate-limited, event-scoped). Door PIN (optional, hashed) gates the
  check-in page; changing it is host-only even for helpers. The
  offline outbox carries no host secret by design.
- Guest: invitation token, scoped to one guest.
- Roles today: host / helper / door / guest. The management-link path
  stays as the save-into-account mechanism — the matrix builds on it, it does
  not replace it.
- Migration path (hard constraint, kept in v2.11): existing events
  never break — 001 is additive, a pre-001 event keeps its secret
  + recovery code and saves into an account cleanly afterwards (proved on real
  Postgres 16, see REPORT.md §v2.11).

## Rate limiting (current)

Postgres atomic counters (`rate_limit_counters`, BIGINT
`window_start`, v2.9/004), FIXED window (one window per key; a
boundary burst of up to 2× the limit is the accepted trade for
exactness — see `SECURITY.md` and the Phase 1 security report's
sliding-window assessment), 429 + `Retry-After`.
Presets: booking 20/min, check-in 60/min, import 10/min, read
120/min, auth 10/min, authEvent 5/min, doorPin 10/min per event +
identity (S-8, only failed PINs spend it), resendEvent 10/min per
event + identity (S-9, second tier after the per-credential
authEvent pre-limit). Every mutation route is
limited. Key format `{preset}:{scope}:{identity}` — the identity
is `account:<id>` when a valid session cookie is present,
otherwise the client IP (v2.11); login + password-reset also
have a per-email `authEvent` bucket (5/min, SHA-256 of the
normalised email). Known gap (unchanged): the VM's egress
rotates source IPs, so per-IP exactness cannot be proven from
this VM — event/account-scoped buckets are the live-provable
ones.

## Migrations (current — formal system, backend wave Phase 1, 2026-12-03)

Versioned migration files + a `schema_migrations` table (shipped
v2.9, backend wave Phase 1). `migrations/NNN-name.sql` (SQLite dialect, translated to
Postgres by the existing translator), applied in numeric order by
`src/lib/migrations.ts`, one transaction each, recording version +
SHA-256 checksum + applied_at. `000-baseline` is a snapshot of the
v2.8 schema (verbatim old `SCHEMA` + the post-v1.1 columns, added by
the runner exactly as the old first-open code did — a fresh migrated
database is byte-identical to a fresh database built by the old
`getDb()`; see `tests/fixtures/v28-schema-sqlite.txt`). On a
pre-migration v2.8 database, 000 is verified and recorded with ZERO
DDL. Shipped since: `001` host accounts (v2.11), `002` rate-limit
counters (v2.9), `003` one-time scratch cleanup, `004` BIGINT
`window_start` hotfix (v2.9.1), `005`/`008`/`009` one-time orphan
cleanups by exact id, `007` guest VIP flag (v2.12), `010`
cross-event FK constraints (v2.14). `006` is the
`rate_limit_hits` drop (S-11, Phase 2 §1 — written and tested in
the tree; its push waits on coordinator sequencing because the
files it touches alongside the migration — `src/lib/backup.ts`,
`src/lib/migrations.ts`, `tests/migrations.test.ts` — are shared
with other in-flight workers). Shipped since 010 (all in the
tree, Phase 2 §1; push status per worker): `012` check-in guest
index, `013` door mode (`events.door_mode`, `checkin_events.method`),
`014` deadline disposition, `015` event templates. `011` is
reserved for SEC-A's composite FKs for `seats.booked_by` /
`held_by` (S-10) and is not yet written. Concurrent migration
runs are serialised by a Postgres advisory lock
(`pg_advisory_xact_lock`, v2.14.1). A shipped migration file is immutable — editing one
trips a checksum mismatch and stops the run.

- `getDb()` opens the connection ONLY and fails fast on an
  unmigrated database (`Database has not been migrated… Run 'npm run
  db:migrate'`). No schema, migration, repair, or seeding runs in
  the request path. The runner (`openDb()` + `applyMigrations()`)
  and `withTransaction()` use the unchecked opener directly.
- Seeding is explicit: `npm run db:seed-demo` (deploy step). The
  demo's self-healing is the demo reset route (`/api/demo/reset`),
  which re-seeds ONLY the fixed demo id when missing — the only
  demo-creating DB write left in the request path.
  `src/instrumentation.ts` does nothing to the database anymore.
- The v1 hall-layout repair no longer auto-runs on first open; it
  is `npm run db:repair` (manual backstop — any database opened
  since v1.1 was already repaired).
- `npm run db:setup` (local seed) and `restoreDatabase()` migrate
  first, because a scratch target may be a fresh empty file.
- Tests: every test database is migrated before use — the vitest
  setup file (`tests/vitest.setup.ts`, registered in
  `vitest.config.ts`) migrates a fallback temp DB, and
  `useTempDb()` (`tests/setup.ts`) migrates each file's own temp
  DB; pg-mem adapters are migrated when installed by
  `__setDbForTests`. No test file migrates on its own.

### Migration workflow (author → number → test → deploy → verify)

1. **Author:** pick the next free number (never reuse, never
   renumber, never edit a shipped file — a new change is a NEW
   numbered file). Write SQLite-dialect SQL; the runner splits it
   into statements (`;` outside strings/comments) and translates
   each for Postgres. Additive by default; a destructive change
   needs a backup first (see Backup + restore) and a named
   down-migration.
2. **Number:** `migrations/NNN-descriptive-name.sql`. Check the
   shipped numbers first: `000`–`055` are taken in the repo today
   (the historical list above stops at 015; 037 = link-lifetime
   grandfathering, 038 = account-data erasure, 039 = erasure
   execution queue + support break-glass D8, 040 = hot-path
   indexes, 041 = FK hot indexes, 042 = FK cascade indexes,
   043 = separate halls, 044 = agent tasks/approvals/audit,
   045 = automation outbox, 046 = tables.straight venue
   geometry, 047 = scale indexes, 048 = event design revisions, 049 = automation inbox,
   050 = webhook delivery, 051 = reminder default triggers,
   052 = guest credential derivation,
   053 = guest import operation key,
   054 = studio create operation key,
   055 = tombstone event indexes);
   the next free number is `056`.
3. **Test:** `tests/migrations.test.ts` — fresh-install
   dump-diff (SQLite + pg-mem), upgrade from a pre-migration
   database (000 recorded, zero DDL, data intact), failure
   (broken migration stops, rolls back, DB still serves reads),
   idempotency, checksum drift. Then the full suite + `tsc` + build.
4. **Deploy:** run `npm run db:migrate` as a deploy step against
   the target database (same `DATABASE_URL` / `DATABASE_PATH` as
   the server) BEFORE the new code serves traffic. Never from a
   request handler. A failed run exits 1 naming the version —
   fix that migration (or write a new one) and run again.
5. **Verify:** `SELECT version, checksum FROM schema_migrations
   ORDER BY version` on the live database shows the new version;
   the deploy's smoke checks (home 200, demo present) still pass.
   If a migration fails halfway, its transaction rolled back —
   the database keeps serving reads on the old schema.

**Rule:** new schema is additive only (new tables / nullable
columns) unless a backup + down-migration exists; nothing renames
or drops a column silently. The last startup-DDL additions before
this system were `audit_log`, `seating_rules`,
`seat_hold_requests` and the three `events` columns (`pick_mode`,
`approval_expectation`, `general_link_opens`) plus v2.8's
`auto_approve_clean` and `decision_reason` — all now inside
`000-baseline`.

## Monitoring (decision, recorded)

Built-in structured logging ships (`src/lib/logger.ts`). Sentry
hook wired 2026-12-15 (market-gaps2 slice A), OFF with no DSN set —
Shady deferred the Sentry account/DSN, branch protection and the
uptime monitor himself until development finishes; none is live.
Wired WITHOUT the
`@sentry/nextjs` dependency: `src/lib/sentry.ts` posts scrubbed
server errors to the free Developer plan (5,000 errors/month,
dropped past quota) only when `SENTRY_DSN` is set in Vercel — OFF by
default, no DSN committed, tokens/PINs/phones/emails redacted
before sending. Shady's console steps + free uptime monitor on
`GET /api/health`: `docs/observability-setup.md`. Backup restore
path is drill-proven (`npm run db:backup-drill`, scratch-only);
honest RTO/RPO in `docs/backup-drill.md`.

## Backup + restore (procedure)

`npm run db:backup` dumps all 58 product tables (`BACKUP_TABLES` in
`src/lib/backup-tables.ts`, counted from the array in this tree — every
table migrations 000–055 create, minus
transient rebuild tables and the dropped `rate_limit_hits`) to JSON
with row counts + a
SHA-256 checksum; `npm run db:restore` restores into a scratch
database (refuses a target that already holds events, unless
`--force`) and verifies counts + checksum. Tested by
`tests/backup.test.ts` and by CI's backup/restore smoke step. Run a
backup before any migration. Backup files contain hashes, never raw
secrets — treat them like a database copy.

## What is deliberately NOT in the architecture

Automatic sending (ever), payments/checkout, rooms (multi-room),
realtime/websockets, subscription billing. Each is out by Shady's
decision; they are recorded as future recommendations only, not
built quietly inside another feature. (Drag-to-move, the template
library, royalty-free music, post-event thank-you/keepsake and
vision photo-reading have all since shipped, so none of them
belongs on this list anymore.)

## Known limitations (honest)

- The async pg pool is capped at 2 connections per serverless
  instance (async data layer, v2.10). Measured ceiling: see the load-test and
  bridge-vs-async benchmark in `REPORT.md` §v2.10 (local production
  build + local Postgres 16 only — live load tests are bound to an
  isolated environment). A plain non-tx SQLite query from another
  request can interleave into an open SQLite transaction at an
  await point (local/dev only; production runs pg with one client
  per transaction).
- `pg-mem` is not proof of live Postgres (known gaps: `listEvents` /
  `suggestSeating` alias selects, triggers, locking, transaction
  isolation). Live proof needs a scratch Neon branch / staging.
- Real-camera QR, real mid-range phone, and live 3D rendering are
  verified only by Shady on his phone — the VM's Chromium cannot
  reach the live site.
- `tablesToSpec` round-trips drawn tables, not the requested spec.
