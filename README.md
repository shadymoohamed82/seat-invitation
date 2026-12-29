# Seat Invitation

**Seat Invitation is an Event Management & Operations Platform** —
cinematic, bilingual (English / Arabic) — linking organizer, guest,
venue and operations team. It serves individuals with personal
occasions (the launch invitation set is wedding, engagement,
birthday and graduation; the architecture and starters also carry
katb kitab, henna and baby, which are not launch occasions) beside
companies, wedding/conference/recurring
organizers and venues, and it is self-serve: register, choose, edit
yourself, publish — never confined to manual done-for-you service.
(The invitation that seats itself is one module inside it, not the
whole product.)
Every guest can pick their own seat in seconds and the host watches the
hall fill live, but seating is one optional module: a wedding may be
confirmation-only on one shared link with no hall and no QR, while a
company dinner runs the full flagship. One engine, every capability an
independent opt-in, defaults true to each persona.

**Current release:** `3.0.0-beta.1` (pre-market release candidate; the
`8ebb0c8` base named in the changelog is historical — work since then
is listed under Unreleased there, and the live head is whatever
`/api/health` reports; see [`docs/versioning.md`](docs/versioning.md)
and [`CHANGELOG.md`](CHANGELOG.md)). Account-based ownership, teams,
permissions, deterministic agent tools and rule-gated automation
(`/automation`: the system prepares reminders/drafts for the
organizer's approval, nothing is sent automatically) are the
activated core, on by default with explicit-off rollback. Pricing
shape and EGP founding amounts (Entry 699, Complete 1,999,
done-for-you 4,999 total, organizer 2,999/event, venue
2,499/month after a free pilot) were approved 2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then; shown on
/pricing (manual-first payment, lock off, none taken yet); the access lock, Better Auth providers,
agent model execution and MCP exposure remain off for the named
external or incomplete prerequisites in the changelog.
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
saved. That finishing accumulation was pushed 2026-12-25 as
`1911fa57fe84` (historical); Product Recovery REC-1..6 then landed
live through REC-7 head `8b2432bcd400` (CI #526 literal success,
2026-12-29, EN/AR text-verified, not visual proof; current
head/CI/live truth: project board, CI run record, /api/health). One authoritative
status/open-items page: [`docs/STATUS.md`](docs/STATUS.md).
The Git tag and GitHub Release are created only after final-head CI is
green and live health reports the same commit.

**Live demo:** https://seat-invitation.vercel.app

**What this platform is, plainly (Arabic first):**
[`docs/platform-vision.md`](docs/platform-vision.md) — electronic
invitations inside one system where the organizer runs occasions,
halls and guests; QR is the organizer's tool for ushers to verify
guests at the door, not a burden forced on every guest.

## The three journeys

- **Guest** — opens an invitation link (no account, ever): a private
  per-guest WhatsApp link, or — the wedding default — one shared link the
  couple sends to all guests. Sees the
  cinematic invitation and confirms — that may be the whole journey.
  Only what the organizer turned on appears: a hall twin in 2D or
  on-tap 3D, seat picking, a meal choice, and a QR entry card for
  the ushers to verify at the door. An off feature leaves no ghost
  step. A "can't make it" path is one tap away.
- **Host** — enters as "I'm celebrating" or "I'm organizing for
  others" (each world clean, never mixed), creates through the one
  Studio door (professional setup behind its folded curtain), pastes
  or imports the guest list (paste-and-organize tidies a pasted list
  into reviewable rows), shares links manually, and runs the occasion
  from four calm rooms (Home · Guests & replies · Invitation · Night;
  Night appears only when the door is on; hall/seats live in Home, meals in Guests, so a confirmation-only occasion is complete with three rooms and no ghost Night) with guest
  filter/search and bulk edit: invited / confirmed / declined /
  pending, the hall filling in real time, meal counts, and prepared
  reminders waiting for approval. Nothing is ever sent automatically.
  Hall owners keep their halls in **My halls** — a hall remembers its photo,
  twin, setups, and past nights.
- **Door team** — one door runtime at `/door?event=<id>` (the legacy
  `/checkin` URL only redirects there, so old printed codes keep working).
  Scans QR entry codes at the door (works offline with an
  outbox that syncs when the connection returns), or checks guests in from a
  name list, per the host's chosen door mode. A second scan shows the
  original entry time instead of double-counting.

## Features

- **Cinematic invitation** — each occasion its own world (shape,
  ritual, palette; brass rationed as a material, never the whole
  identity), editorial names, an organizer brand-colour accent
  with guaranteed contrast.
- **Seat self-pick** — 5-minute holds, atomic confirm-and-book; a seat can
  never be double-booked (proven under 24-way concurrency, see Testing).
- **Hall twin** — a faithful 2D map and an on-tap 3D view of the venue;
  hosts can draw or describe their own hall, or start from presets.
- **Modular events** — hall, seating, and meals are each optional, decided by
  data, not by event type. Annual dinners, weddings, conferences, standing
  receptions, and custom events share one engine.
- **Templates & organizer home** — private saved templates plus **ten
  built-in occasion starters** (annual dinner, wedding, engagement, katb
  kitab, henna, birthday, graduation, baby shower, standing reception,
  conference — the launch invitation set is wedding, engagement,
  birthday, graduation; the rest are starters the architecture
  carries, not launch occasions), organizer identity and defaults
  that flow into new events.
  Occasion starters (wedding/engagement/katb kitab/henna/birthday/
  graduation/baby shower) default to confirmation-only: one shared link
  for all guests, no hall, no meals, no QR — each remains an explicit
  opt-in, and private per-guest links stay a host choice, never forced.
- **Persona front door** — Weddings, Halls & Parties, Conferences, and
  Companies each open into their own separated world with its own
  vocabulary and templates.
- **My halls** — a hall is a versioned, owner-scoped asset (photo, twin,
  named setups, past nights), so a repeat night starts in one tap.
- **Guest management** — filter/search, bulk edit with undo, and
  paste-and-organize for guest lists.
- **Access control (built, flag OFF)** — registration, one private draft,
  and a per-event publish pass exist behind `ACCESS_LOCK_MODE`, which is
  **off**: there are no price or lock walls in the live product today.
  Enforcing it is forbidden until the grandfather backfill has run and the
  operator passkey gate verifies.
- **Mascot assistant** — the small nameless teddy is always present
  and draggable out of the way; tap him for help where you are. He
  drafts wording in place (the organizer approves and sends; never
  automatic) and can propose an event from a plain-language
  description as an editable card. Only names and event details are
  sent to the model — never phone numbers or entry codes. See
  [`docs/platform-vision.md`](docs/platform-vision.md).
- **Bilingual, properly** — English and Arabic are both first-class, with
  full RTL layout and language purity in the UI.
- **Roles & isolation** — account-based organizer authority is the
  shipped default (`ORGANIZER_ACCOUNT_AUTHORITY` unset = on; explicit
  `off`/`0`/`false` is the legacy rollback): the organizer account +
  team roles are the only organizer authority and no host secret is
  issued — guest links and the door credential are separate and stay.
  Strict per-account isolation; team workspaces (`TEAM_WORKSPACES`)
  are likewise default-on. See
  [`docs/account-model.md`](docs/account-model.md).
- **Platform admin** — operator-only aggregate overview (accounts/events/
  usage counts, demo excluded, no guest data), entitlement ledger and
  activation queue; every view and change audit-logged.
- **Health** — `GET /api/health` answers liveness + database reachability
  (`200 {status:"ok",db:true}` / `503 {status:"degraded",db:false}`,
  short deployed commit when the platform reports one, no other data,
  `Cache-Control: no-store`, rate-limited). Operator-only
  `GET /api/operator/metrics` adds per-instance uptime, log/error
  counters and health-probe outcomes since instance start (counts
  only, reset on deploy; `docs/observability-setup.md` §3).
- **Occasion ceremony worlds** — eleven distinct worlds (wedding,
  engagement, katb kitab, henna, birthday, graduation, baby shower,
  annual dinner, conference, standing reception, halls), each its own
  shape, imagery and ritual — never one template renamed. The wedding
  opens with a couple-initials envelope seal the guest taps to enter,
  then hero, countdown, programme, location and music; guest copy
  never exposes internal feature state.
- **One identity system** — Arch-in-the-Night across landing,
  organizer home, templates gallery, editor, invitation and door;
  the Winter Arch (Christmas) look is an edition of that system, not
  an isolated invitation piece: a seasonal template and elegant
  seasonal marketing for Christmas parties, winter weddings and
  end-of-year dinners alike — never wedding-only. The small teddy
  mascot (deliberately nameless) is the always-present draggable
  assistant; he never replaces the couple/organizer as the formal
  face of an occasion and never blocks the door lane.
- **Editor + lifecycle** — numbered section editor beside a live
  preview (remove/add/reorder whole sections, autosave), tap-to-type
  edit-in-place, post-event thank-you/keepsake guest state on the
  same link, storage quota guard on host photo writes.
- **Account data rights** — owner export and operator-queued erasure
  (never automatic), support break-glass as a time-boxed read-only
  counts grant; see `SECURITY.md`.
- **Visitor analytics** — privacy-respecting, cookieless, with guest codes
  and host secrets stripped from URLs before anything leaves the browser.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 3, self-hosted fonts (Fontsource) |
| Database | PostgreSQL (Neon) in production via `pg`; SQLite for local dev |
| Validation | Zod 4 |
| 3D | three.js with React Three Fiber / drei (lazy, on explicit tap) |
| AI | Vercel AI SDK with Google Gemini (free tier) |
| Hosting | Vercel (git auto-deploy), Neon Postgres |
| Tests | Vitest, Playwright screen verification |

No paid services: the platform runs on free tiers and self-built pieces.

## Architecture

Feature modules live behind `index.ts` boundaries — each feature is
independent, imports go through the public surface, and an AST-based
boundary checker (`scripts/check-feature-boundaries.mjs`, TypeScript
compiler API, also covered by `tests/feature-boundaries.test.ts`)
keeps it that way. Eleven legacy re-export shims in `src/lib/` remain
as recorded exceptions; the inventory, owners and deletion triggers
live in the checker's `LEGACY_SHIMS` registry and
`docs/feature-boundary-audit.md`:

```
src/
  app/          Routes: invitation, dashboard, door (/checkin redirects), halls, home, API
  components/   Shared UI components
  features/
    access/         Access lock (flag OFF), publish pass, activation, operator
    account-data/   Owner export + operator-queued erasure
    ai/             AI provider and prompts
    ai-assistant/   Always-present draggable mascot assistant
    auth/           Better Auth, staged (flag OFF, migration 034)
    checkin/        QR/manual check-in engine
    door/           Door runtime (credential, PIN, offline outbox)
    demo-samples/   Living-demo sample guests
    door-rush/      Door rush recovery (walk-ins, offline queue, waitlist)
    events/         Event lifecycle, creation, settings
    guests/         Guest list, invitations, seat-pick requests, bulk edit
    halls/          My halls — versioned hall assets and setups
    host-calm/      Exception inbox, catering freeze, print pack
    organizer/      Organizer home, identity, defaults
    seating/        Hall twin, seat map, booking engine
    team/           Team workspaces (default-on, migration 035)
    templates/      Private template library + 10 occasion starters
    wedding-film/   Couple's one-link film and hall choice
  lib/          Shared infrastructure (db, auth, i18n, shared helpers)
migrations/     Versioned SQL migrations (000–055, next free 056), applied at deploy time
scripts/        Seed, migrate, backup/restore, concurrency proofs and manual scratch-only load scenarios (not CI load proof; docs/pg-race-proof.md)
tests/          Vitest suite
docs/           Design and decision records
```

Database schema changes are additive, versioned migrations with checksums,
applied during the production build (see `DEPLOYMENT.md`).
## API contract

The first-party API is documented as an OpenAPI 3.1.2 contract generated
from the Zod schemas the routes validate with: committed at
`docs/openapi.json`, served at `GET /api/openapi.json`, and rendered
read-only at [`/docs`](https://seat-invitation.vercel.app/docs)
(Try-it off — credentials are bearer-equivalent). Regenerate with
`npm run openapi:generate`; CI fails when the committed spec is stale,
when a route is neither documented nor excluded with a reason, or when
a change breaks the contract.

## Demo state

The landing leads with the sample wedding (guest door:
`/templates/sample/wedding`, nothing recorded) and a quiet organiser
link; the Meridian Labs sample company dinner (seating, meals, QR
door, team) is demoted to a quiet line. Meridian is reseeded daily
by cron with clearly-badged sample guests and is the only event
anonymous visitors can see. Real events are never touched by the
demo reset. Migrations run `000`–`055` (next free `056`).

## Local setup

Requirements: Node.js 24+.

```bash
npm install
npm run db:setup   # seed the demo event into local SQLite
npm run dev        # http://localhost:3000
```

Judge speed on the production build, not dev:

```bash
npm run build
npm run start
```

### Environment variables (names only)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection (production, required on Vercel). Unset → local SQLite for dev/test/scratch only; production without it (and without an explicit `DATABASE_PATH`) refuses to start rather than writing to an ephemeral file. |
| `DATABASE_PATH` | Local SQLite file override. |
| `CRON_SECRET` | Authenticates the daily demo-reset cron. |
| `GEMINI_API_KEY` | Enables the AI assistant and hall-photo vision. |
| `GEMINI_MODEL` | Optional model override. |
| `HOLD_MINUTES` | Seat-hold length (default 5). |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for links and previews. |
| `ACCESS_LOCK_MODE` | Access-lock stage. **Off by default and off in production** — no lock or price walls. Do not set an enforcing stage until the grandfather backfill has run and the operator passkey gate verifies. |
| `LINK_LIFETIME_MODE` | Link-lifetime stage (`off`/`shadow`/`enforce`). **Enforce by default** (unset = enforce) for non-grandfathered events; existing events are grandfathered (migration 037) and never refused, the demo is exempt. `shadow` evaluates/logs only; explicit `off` is the rollback. |
| `ORGANIZER_ACCOUNT_AUTHORITY` | Account-based organizer authority. **On by default** (unset = on): account + team roles are the only organizer authority, anonymous creation is refused, no host secret is issued, legacy secrets retire when the event is saved into an account. Explicit `off`/`0`/`false` rolls back to the legacy management-link product (retired secrets stay retired). |
| `TEAM_WORKSPACES` | Team workspaces (migration 035). **On by default** (unset = on). Explicit `off`/`0`/`false` rolls back: team routes answer 404, tables dormant, no data loss. |
| `SENTRY_DSN` | Optional error reporting (free tier, scrubbed, server-only). **Unset by default and in production** — deferred by Shady's decision until development finishes; no DSN is committed. |
| `AGENT_TOOLS` | Agentic tools runtime (registry, approvals, audit, durable tasks — migration 044). **On by default** (deterministic core; unset = on). Explicit `off` rolls back: proposer/approval/analytics routes answer 404, rows dormant. Model execution stays behind `AGENT_MODEL` (off). See `docs/agentic-tools.md`. |
| `AGENT_AUTOMATION` | Event-driven automation core + durable outbox (migration 045) + organizer inbox (migration 049). **On by default** (unset = on): `/automation` is live, proactive default reminders watch by themselves (migration 051) and prepare reminders/drafts for the organizer's approval, nothing is ever sent automatically. Explicit `off` rolls back (emit/worker stop, page+API 404, rows dormant). Separate from `AGENT_TOOLS` on purpose. See `docs/agent-automation-events.md` and `docs/reminder-proactivity.md`. |
| `PHOTO_OBJECT_STORAGE` | R2 photo object storage. **Complete valid R2 config engages it** (unset or `1`); explicit `off` holds it staged; no live bucket round-trip is claimed; data-URL storage stays the fallback (`docs/object-storage-r2.md`). |
| `AI_ORG_QUERY_PHRASING` | AI phrasing of organizer answers. **On by default** (unset or exact `on`, provider key still required; no key = deterministic template answer). Explicit `off`/`0`/`false` disables. |
| `AUTH_BETTER_ENABLED` | Better Auth stage. **Off by default and off in production** — handler/status answer 404, legacy sign-in untouched. Provider names when flipped: `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`/`MICROSOFT_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`. |

Never commit real values; `.env.local` is git-ignored.

## Scripts

```bash
npm run dev               # development server (Turbopack)
npm run build             # production build
npm test                  # full Vitest suite
npm run test:concurrency  # 24 parallel attempts on one seat → exactly 1 winner
npm run test:pg-race      # booking races on REAL Postgres (localhost only; CI pg-race job)
npm run verify:screens    # screenshot key screens (EN/AR, phone/desktop)
npm run db:migrate        # apply migrations
npm run db:seed-demo      # reseed the demo event
npm run db:backup         # logical backup
npm run db:restore        # restore from backup
npm run load:test         # booking-path load check (local build only)
npm run access:backfill   # access-lock grandfather backfill plan (dry-run)
```

## Testing

- **Full Vitest suite in CI** on every push, covering booking races, door modes, permissions, i18n purity,
  contrast, migrations, feature boundaries, the OpenAPI contract, the
  access route inventory, and `/api/health` (including the DB-down path).
  Suite tallies live in the CI run, not copied here where they go stale.
- **Concurrency proof:** 24 simultaneous attempts to book one seat produce
  exactly one winner and one booking.
- **Real-Postgres race proof:** `npm run test:pg-race` races
  hold/confirm/decline/change/swap/assign against real PostgreSQL row
  locks (the SQLite suite and pg-mem cannot prove these) and fails on
  any inconsistent final state. CI runs it as the `pg-race` job on a
  throwaway TLS cluster; the script refuses any non-localhost
  `DATABASE_URL`.
- **Screen verification:** Playwright screenshots of the money screens in
  English and Arabic, phone and desktop widths, light and dark.
- **CI:** every push to `main` runs the suite on GitHub Actions before the
  Vercel deployment is considered done.

## Deployment

Production runs on Vercel with Neon Postgres; pushes to `main` auto-deploy
after CI. A daily cron resets the public demo. Full details, environment
variables, verification steps, and rollback: [`DEPLOYMENT.md`](DEPLOYMENT.md).
Architecture decisions: [`ARCHITECTURE.md`](ARCHITECTURE.md). Security model:
[`SECURITY.md`](SECURITY.md).

## Current state & what remains

Built since historical base `36d19ca` (CI #319), through release `3.0.0-beta.1` and the Unreleased rounds in CHANGELOG.md — the agentic rounds: agent-tools registry/approvals/audit/idempotency with durable task persistence (migration 044) and owner approval panels, deterministic event/seating analytics, event-driven automation core with durable outbox (migration 045) and organizer inbox (migration 049; `/automation` live, drafts wait for organizer approval), MCP preparation with no exposure (manifest + pure handler + OAuth contract, every `tools/call` refused), SEO/AEO/GEO with solution and Egyptian local occasion pages, privacy-safe growth measurement, explained counters, personalized named invitations beside the one-link choice, and screens-depth passes over landing/dashboard/editor/invitation/door/solutions/trust — deterministic agent tools (`AGENT_TOOLS`) and automation (`AGENT_AUTOMATION`) **on by default** with explicit-off rollback, model execution (`AGENT_MODEL`) and MCP exposure still off; plus clarity wayfinding + one gold landing step + loading skeletons + on-device draft persistence, full nonce CSP, hardening rounds 1–2, R2 photo adapter engaging only with complete R2 config, team lifecycle + role UI (on by default), /privacy + /help trust pages, stranger-alone rehearsal, worlds-purity halls, guided demo, nameless teddy assistant, plus two public entrances with separated worlds, ten occasion starters, eleven occasion ceremony
worlds with the seal tap-to-enter wedding, confirmation-only occasion
defaults, organizer front centre (clients/calendar/my halls/team/
repeat-a-night), numbered section editor + tap-to-type edit-in-place,
post-event thank-you/keepsake, My halls, unified door with mandatory
door credential, four-room occasion dashboard, guest filter/search/bulk +
paste-and-organize, host needs HN1–HN5, hall twin 2D with eye-level
3D from door and seat (stylized-faithful, not photo-accurate — the
real-photo side-by-side is still owed), AI assistant as ask/write/do
in the organizer journey (never automatic sending), wedding film,
host calm, door-rush recovery, night producer, OpenAPI contract,
operator platform-admin overview, account export/erasure, one
Arch-in-the-Night identity with the Winter Arch edition, and the
account-based authority, team workspaces and link-lifetime
**activated on by default**; access lock and Better Auth providers
remain **OFF** for their named external prerequisites, while
pricing founding amounts are public on /pricing as live test amounts only (model reopened 2026-12-22, pricing DEFERRED 2026-12-23 until finished; lock off, no payment taken yet, no manual-payment number displayed; no price, lock or
registration walls for guests or door team). Design verdict
is honestly FIX-closer, not PASS, until Shady's phone pass.

## Roadmap (current)

Market-readiness, not feature sprawl: prove commercial readiness of
what exists, name only real launch gaps, keep the demo stable and
clean. In order: (1) Shady's phone/visual verdict on the ceremony
worlds and core surfaces; (2) the flag-flip chain, each step
live-verified — platform finished → pricing recalculated/final amounts (founding amounts reopened 2026-12-22, pricing DEFERRED 2026-12-23 until finished, live test amounts only, lock OFF) → custom
domain → provider console setup → operator passkey enrolment → live
grandfather backfill → staged flips (lock / auth / link-lifetime;
account authority and team workspaces are already default-ON),
never before their operating requirements verify; (3) launch ops
proof (backup cadence, staging-Postgres proof; stranger-alone
rehearsal is automated in-tree, real first-client run still owed). Sentry DSN, branch protection and the uptime monitor are
deferred by Shady's own decision until development finishes — they
are not forgotten, and no doc may present them as live. The
consolidated owned open list lives in
[`docs/notes-checklist-20261215.md`](docs/notes-checklist-20261215.md)
§M; launch essentials vs deferrable are separated in
[`docs/leftovers-audit.md`](docs/leftovers-audit.md).

What remains is also separated in
[`docs/leftovers-audit.md`](docs/leftovers-audit.md): **launch
essentials** (the flag-flip chain and its Shady decisions — final
amounts, custom domain, operator passkey enrolment, provider console
setup) vs **deferrable** (subscription producer, support break-glass
beyond today's operator recovery, account suspension / data export /
storage quotas, checkout providers). No dates are promised; nothing
flips itself.

## Licence

Private and proprietary. All rights reserved. This repository is not
open-source; no licence is granted to use, copy, or distribute its contents.
