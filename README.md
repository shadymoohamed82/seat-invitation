# Seat Invitation

**The invitation that seats itself.**

A cinematic, bilingual (English / Arabic) event-invitation platform where every
guest picks their own seat in seconds — and the host watches the hall fill
live. One booking engine for anything reserved on a map (seat, table, room);
the first interface is the invitation itself.

**Live demo:** https://seat-invitation.vercel.app

## The three journeys

- **Guest** — opens an invitation link (no account, ever): a private
  per-guest WhatsApp link, or — the wedding default — one shared link the
  couple sends to all guests. Sees the
  cinematic invitation, explores a twin of the real hall in 2D or 3D, picks a
  seat, confirms with a meal choice, and receives a QR entry card. A
  "can't make it" path is one tap away.
- **Host** — enters through a persona door (Weddings, Halls & Parties,
  Conferences, or Companies; each door is its own world, never mixed),
  creates the event (by form, template, or by describing it to the AI
  assistant), pastes or imports the guest list (paste-and-organize tidies a
  pasted list into reviewable rows), sends the links, and runs the night
  from a live dashboard divided into five groups (Tonight · Guests &
  replies · Seating · Share & print · Access & setup) with a fixed host
  menu, guest filter/search and bulk edit: invited / confirmed / declined /
  pending, the hall filling in real time, meal counts, and who still needs a
  reminder. Reminders are always manual — nothing is ever sent automatically.
  Hall owners keep their halls in **My halls** — a hall remembers its photo,
  twin, setups, and past nights.
- **Door team** — one door runtime at `/door?event=<id>` (the legacy
  `/checkin` URL only redirects there, so old printed codes keep working).
  Scans QR entry codes at the door (works offline with an
  outbox that syncs when the connection returns), or checks guests in from a
  name list, per the host's chosen door mode. A second scan shows the
  original entry time instead of double-counting.

## Features

- **Cinematic invitation** — black and champagne gold, script names, serif
  wording, an organizer brand-colour accent with guaranteed contrast.
- **Seat self-pick** — 5-minute holds, atomic confirm-and-book; a seat can
  never be double-booked (proven under 24-way concurrency, see Testing).
- **Hall twin** — a faithful 2D map and an on-tap 3D view of the venue;
  hosts can draw or describe their own hall, or start from presets.
- **Modular events** — hall, seating, and meals are each optional, decided by
  data, not by event type. Annual dinners, weddings, conferences, standing
  receptions, and custom events share one engine.
- **Templates & organizer home** — private saved templates, starter
  templates, organizer identity and defaults that flow into new events.
  The wedding template defaults to one shared link for all guests (private
  per-guest links remain a host choice, never forced).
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
- **AI assistant** — a floating assistant on host pages that drafts wording
  in place (the host approves and sends; never automatic) and can create an
  event from a plain-language description with an editable proposal card.
  Only names and event details are sent to the model — never phone numbers
  or entry codes.
- **Bilingual, properly** — English and Arabic are both first-class, with
  full RTL layout and language purity in the UI.
- **Roles & isolation** — host accounts, one deputy per event, a shared door
  PIN, per-event secret links, and strict per-account isolation.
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
    access/         Access lock (flag OFF), publish pass, activation
    ai/             AI provider and prompts
    ai-assistant/   Floating host assistant
    auth/           Better Auth, staged (flag OFF, migration 034)
    demo-samples/   Living-demo sample guests
    door-rush/      Door rush recovery (walk-ins, offline queue, waitlist)
    events/         Event lifecycle, creation, settings
    guests/         Guest list, invitations, seat-pick requests, bulk edit
    halls/          My halls — versioned hall assets and setups
    host-calm/      Exception inbox, catering freeze, print pack
    organizer/      Organizer home, identity, defaults
    seating/        Hall twin, seat map, booking engine
    templates/      Private template library
    wedding-film/   Couple's one-link film and hall choice
  lib/          Shared infrastructure (db, auth, i18n, shared helpers)
migrations/     Versioned SQL migrations (000–036), applied at deploy time
scripts/        Seed, migrate, backup/restore, concurrency and load proofs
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

The public demo (Meridian Labs annual dinner, 120 seats) is reseeded
daily by cron and carries clearly-badged sample guests; it is the only
event anonymous visitors can see. Real events are never touched by the
demo reset.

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
| `DATABASE_URL` | Postgres connection (production). Unset → local SQLite. |
| `DATABASE_PATH` | Local SQLite file override. |
| `CRON_SECRET` | Authenticates the daily demo-reset cron. |
| `GEMINI_API_KEY` | Enables the AI assistant and hall-photo vision. |
| `GEMINI_MODEL` | Optional model override. |
| `HOLD_MINUTES` | Seat-hold length (default 5). |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for links and previews. |
| `ACCESS_LOCK_MODE` | Access-lock stage. **Off by default and off in production** — no lock or price walls. Do not set an enforcing stage until the grandfather backfill has run and the operator passkey gate verifies. |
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

- **3,196 tests** in 285 files in the staged repo tree (counted by a
  full `npm test` run on the close-round merged tree, 2026-12-14:
  3,191 passed, 5 skipped), covering
  booking races, door modes, permissions, i18n purity, contrast,
  migrations, and feature boundaries. The live head `b638e7ed`
  (Wave 3, CI #188) carried 2,825.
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

## Roadmap

Live at head `b638e7ed` (Wave 3, CI #188): persona front door, wedding
one-link default, My halls, unified door, five-group dashboard with host
menu, guest filter/search/bulk, paste-and-organize, and the access lock
built behind its flag (off — no walls).

Wave 4 plus Track B are **merged in the repo and staged, not live**:
hall-twin fidelity, the wedding film with the couple's hall choice,
host calm, door-rush recovery, the night producer, the declutter
round (persona worlds separated, monogram seal removed, cabaret hall
retired), AI consolidation (row 7), the OpenAPI contract, host needs
HN1/HN3 (migration 033), and Better Auth staged behind its flag
(migration 034, off), and team workspaces staged behind
their flag (migration 035, off). Nothing staged is part of the live product
until it is pushed, CI-green, and verified live. No dates are
promised.

## Licence

Private and proprietary. All rights reserved. This repository is not
open-source; no licence is granted to use, copy, or distribute its contents.
