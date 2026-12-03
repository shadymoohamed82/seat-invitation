# Changelog

All notable changes to the Seat Invitation System. The full story of
each round — root causes, evidence, files changed — lives in
`REPORT.md`. This file is the short version: what changed, in order.

## v2.8 — Architecture round Wave 2: UI/UX (2026-12-03)

**Rules engine UI:** Seating rules panel on the dashboard (count,
type chips, add/remove with add-time conflict + fit validation,
unsatisfiable-rule warnings); per-table rule verdicts in bulk seating
("Fits the rules" / "Breaks a soft rule" / "Blocked — must-apart" /
"Blocked — must sit together").

**Control dial UI:** Instant vs Approval in Settings + at creation;
approval queue workspace (bulk approve-clean, approve-all two-tap,
select + approve, filters, oldest-first, empty state); guest waiting
screen (survives reload) with approval expectation + bounded soft-hold;
auto-approve-clean (default OFF); deadline auto-decline sweep; mode
switch with pending-queue disposition.

**Door tool UI:** new `/door` PIN-gated, event-scoped view — progress
at a glance, big scan + typed-code fallback, last-scan card, search +
guest detail + manual check-in, collapsible still-outside list,
offline indicator; door setup checklist on the dashboard; two new
PIN-gated routes (`/api/checkin/guests`, `/api/checkin/manual`).

**Ticket artefact + error UI:** entry card redesigned to the fixed
hierarchy (identity → name → Table/Seat hero → meal → QR + code) with
"Find my table" (opens the map zoomed to the table); WhatsApp message
reshaped (name first, 3 lines) + per-guest og preview tags; shared
`noticeForCode` error helper adopted in Dashboard + InviteFlow +
CheckInPage; dashboard 3D viewing mode ("See the hall in 3D").

**Tests:** 625/625 (was 588/588; +37 new). Build green, `tsc` clean.
`verify:screens -- --guest` light + dark PASS (EN + AR, 1280 + 390);
supplemental door/queue/waiting/3D checks all pass. Live
verification: see REPORT.md §v2.8.

## v2.7 — Architecture round: proposals + safe fixes (2026-12-03)

**Proposals only (no code — awaiting Shady's approval):**
`~/workspace/research_notes/architecture-round-20261203/proposals/`
- `async-data-layer.md` — replace the sync pg bridge with a Next.js-native async data layer (recommendation: full rewrite, or keep-the-bridge + measure first).
- `host-accounts-auth.md` — host accounts, DB sessions (scrypt, `node:crypto`), RBAC, CSRF (recommendation: hand-rolled opaque sessions, not Better Auth, not Clerk).
- `rate-limiting.md` — distributed rate limiting via Postgres atomic counters (audit: `read` preset unused, no `auth` preset, check is 3 statements, in-memory fallback fails open).
- `migrations.md` — formal versioned migrations + `schema_migrations` (recommendation: versioned files, or harden startup migrations first).

**Safe fixes shipped:**
- Unified API error codes (`src/lib/error-codes.ts`): every error returns `{ error, code }` from one registry; `api.ts` maps BookingError + validation + rate-limit + not-found to codes. Frontend translates codes, never English strings.
- Structured JSON logging (`src/lib/logger.ts`) + audit trail (`audit_log`, `src/lib/audit.ts`, `GET /api/events/[id]/audit`) for sensitive ops.
- Backup + restore (`src/lib/backup.ts`, `npm run db:backup` / `db:restore`): logical JSON dump + checksum, restore-into-scratch verification. Tested.
- REST contract tests (`tests/api-contract.test.ts`); E2E CI (`.github/workflows/ci.yml`: test + tsc + build + concurrency on push/PR, backup/restore smoke, verify:screens weekly/manual).
- Monitoring decision recorded: Sentry Developer free tier fits on paper ($0, 1 user, 5,000 errors/mo, dropped past quota) but is NOT wired — no account/DSN exists and `@sentry/nextjs` needs approval. Built-in logging ships.
- Generator + feature APIs: curved theatre rows (12 max, 6.6% pitch — the straight 5.6% pitch fails the gate on phones, proved by probe); dance-floor centre clearing in 3-column halls (cost 2 tables in a 10-table hall, 3 in an 11–12-table hall — the bottom middle table's top edge still grazes the floor; the greedy removal is proved by the gate, and the fix offered carries the real count); table `displayName` persists through creation (proved by test); seating-rules engine (must_together / prefer_near / must_apart / vip_near_stage + evaluation warnings + must_together units in suggestions); control dial (`pick_mode` instant/approval + hold-request queue + approval endpoint); door-tool fields (approval expectation, general-link open count).
- Docs: new `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md` (this file), `DEPLOYMENT.md`; README refreshed (544 → 588 tests, CRON_SECRET set, git auto-deploy on).

**Tests:** 588/588 (was 544/544; +44 new). Build green, `tsc` clean,
concurrency 24→1. Load test (`scripts/load-test.ts`, built-in fetch
only) run against the local production build — see REPORT.md §v2.7
for the numbers. Live load/concurrency probes NOT run on production
(isolated-environment rule); live smoke was home 200 + `/api/events`
demo-only.

## v2.6.1 — Final-review QA defects (2026-12-03)

- "1 Seats" → "1 Seat" (guests page); Arabic table groups silently
  dropped → unified regex. Tests 544/544.

## v2.6 — Final review round (2026-12-02/03)

- Backend: host recovery + named deputy, door readiness API
  (still-outside list, check-in events picker), guest seat/meal
  change + resend-my-link, accessibility flags, five new hall types
  (Gala, Cabaret, Theatre, Garden, Banquet), AI-vision integration
  (pluggable, honestly 503s without `GEMINI_API_KEY`), parser +
  generator room features, keep-apart rules, numbers deadline +
  freeze, house templates. Tests 506.
- UI/UX + Frontend: 3D hall view (lazy, opt-in), check-in guard,
  map zoom, Arabic font work. Tests 544/544 after the v2.6.1 fixes.

## v2.5.1 — Final fix round (2026-12-02)

- Door-PIN leak closed on all five serialisation paths; PIN hashed
  at rest; check-in PIN field fixed; suggestions place groups as one
  unit; orphans removed by exact-ID cleanup rules; CSV Answers
  column. Tests 393/393.

## v2.5 — Shady's second live-test fix round (2026-12-02)

- Big halls to 300 seats, party shortfall refusal + declared shrink,
  meals per seat, custom questions + guest notes, .ics Africa/Cairo,
  check-in refuses unconfirmed guests, door PIN, shared-DB rate
  limiting, CSV + Phone column, wa.me reminders. Tests 381/381.

## v2.4–v2.4.3 — Shady's live-test fix round (2026-12-02)

- Party-size guest flow, truthful zero line, saved halls hidden,
  deleted-event tombstones (410s), counters sum to Invited.
  Tests 304/304.

## v2.3–v2.3.1 — Custom Venue (2026-12-02)

- Free-text venue descriptions (EN/AR) → generated hall map →
  review → tap corrections → map lock after first booking; photos
  in the DB as data URLs. Tests 280/280.

## v2.2–v2.2.2 — Demo + Delete (2026-12-02)

- Demo explore mode (open to any visitor), delete event (host-gated,
  two-tap), home guidance. Tests 192/192.

## v2.1 — Live (2026-12-02)

- Postgres swap (Neon via Vercel Marketplace), live at
  https://seat-invitation.vercel.app. Tests 192/192.

## v1.5–v1.1 — Fix rounds (2026-12-01/02)

- Hall-map overlap fix, two hall shapes, secret-link host auth,
  settings UI, design + dark mode, language purity, duplicate,
  calendar language, two-tap VIP. Tests 51 → 124.
