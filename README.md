# Seat Invitation

**The invitation that seats itself.**

A cinematic, bilingual (English / Arabic) event-invitation platform where every
guest picks their own seat in seconds — and the host watches the hall fill
live. One booking engine for anything reserved on a map (seat, table, room);
the first interface is the invitation itself.

**Live demo:** https://seat-invitation.vercel.app

## The three journeys

- **Guest** — opens a private WhatsApp link (no account, ever), sees the
  cinematic invitation, explores a twin of the real hall in 2D or 3D, picks a
  seat, confirms with a meal choice, and receives a QR entry card. A
  "can't make it" path is one tap away.
- **Host** — creates the event (by form, template, or by describing it to the
  AI assistant), pastes or imports the guest list, sends private links, and
  runs the night from a live dashboard: invited / confirmed / declined /
  pending, the hall filling in real time, meal counts, and who still needs a
  reminder. Reminders are always manual — nothing is ever sent automatically.
- **Door team** — scans QR entry codes at the door (works offline with an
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
independent, imports go through the public surface, and a boundary checker
(`scripts/check-feature-boundaries.mjs`, also covered by
`tests/feature-boundaries.test.ts`) keeps it that way:

```
src/
  app/          Routes: invitation, dashboard, door, check-in, API
  components/   Shared UI components
  features/
    ai/             AI provider and prompts
    ai-assistant/   Floating host assistant
    demo-samples/   Living-demo sample guests
    events/         Event lifecycle, creation, settings
    guests/         Guest list, invitations, seat-pick requests
    organizer/      Organizer home, identity, defaults
    seating/        Hall twin, seat map, booking engine
    templates/      Private template library
  lib/          Shared infrastructure (db, auth, i18n, shared helpers)
migrations/     Versioned SQL migrations (000–022), applied at deploy time
scripts/        Seed, migrate, backup/restore, concurrency and load proofs
tests/          Vitest suite
docs/           Design and decision records
```

Database schema changes are additive, versioned migrations with checksums,
applied during the production build (see `DEPLOYMENT.md`).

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

Never commit real values; `.env.local` is git-ignored.

## Scripts

```bash
npm run dev               # development server (Turbopack)
npm run build             # production build
npm test                  # full Vitest suite
npm run test:concurrency  # 24 parallel attempts on one seat → exactly 1 winner
npm run verify:screens    # screenshot key screens (EN/AR, phone/desktop)
npm run db:migrate        # apply migrations
npm run db:seed-demo      # reseed the demo event
npm run db:backup         # logical backup
npm run db:restore        # restore from backup
npm run load:test         # booking-path load check (local build only)
```

## Testing

- **2,508 tests passing / 5 skipped / 0 failing** (Vitest, December 2026),
  covering booking races, door modes, permissions, i18n purity, contrast,
  migrations, and feature boundaries.
- **Concurrency proof:** 24 simultaneous attempts to book one seat produce
  exactly one winner and one booking.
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

In progress, in order: host-experience polish (guest filtering, dashboard
division, fixed host menu), access control (registration + per-event pass),
modern sign-in (OAuth), hall-twin fidelity, and deeper AI assistance.
No dates are promised; each step ships only when pushed, CI-green, and
verified live.

## Licence

Private and proprietary. All rights reserved. This repository is not
open-source; no licence is granted to use, copy, or distribute its contents.
