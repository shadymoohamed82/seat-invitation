# Seat Invitation System — Deployment-Readiness Report

**Date:** 1 December 2026
**What this is:** the fixed version of the Seat Invitation System, after Shady
ran v1 on his laptop and reported (1) it is very slow and laggy, (2) many
things do not work when clicked, (3) he does not want a hardcoded venue photo.
This report lists every issue found with its root cause, what was fixed and
how, the test results, the measured production performance, and what is still
missing before a real public launch.

**How to run it:** Node 22+ (ideally 24 — `node:sqlite` needs it), then
`npm install` → `npm run db:setup` → `npm run build` → `npm run start`
(or `npm run dev` for development — but judge speed on the **production**
build, not dev; see issue #1).

---

## 1. Issues found — with root causes

### Issue 1 — Very slow and laggy
**Root causes (all measured on the production build, not guessed):**

| # | Cause | Evidence |
| --- | --- | --- |
| 1a | **The demo venue photo was 1.97 MB** (`public/venues/grand-hall.png`), rendered as a plain `<img>` with no optimisation and no lazy loading — on the home page, dashboard, invite flow (×2), venue picker and general-link form. | Home first load: **2,419 KB total, of which 1,921 KB was the image**. Venue picker: **2,897 KB, 2,363 KB images**. |
| 1b | **Shady ran `npm run dev`.** Next.js dev mode compiles on demand: cold home TTFB **3.65 s** in dev vs **0.14 s** in production. The first thing he felt was dev-mode compilation, not the product. | Measured TTFB, dev vs prod, same machine. |
| 1c | **The dashboard re-downloaded and re-rendered the whole hall every 3 s.** The 3 s poll fetched the full event payload (~50 KB: 120 seats + guests) and re-rendered all 120 seat dots. | `/api/events/:id` totalled ~544 KB across one test session; `/api/invite/:token` ~308 KB. |
| 1d | **The seat map was the most expensive paint on the page.** 120 dots, each with a blurred `box-shadow` glow, re-rendered every 3 s. | Profiled during the poll cycle. |
| 1e | **jsQR (the QR scanner) was bundled into the check-in page's first load** (~130 KB) even though it is only needed when the camera starts. | Check-in First Load JS was ~156 kB, the largest page. |
| 1f | **20 font CSS imports** in `globals.css`, including fonts never used (Pinyon Script, Jost, Cormorant italics). | Counted in `globals.css`. |

**What was NOT the problem:** the JS bundle. First Load JS was only
103–156 kB — the bundle was never the bottleneck.

### Issue 2 — "Many things do not work when clicked"
**Root cause: almost nothing was actually broken.** A Playwright sweep
clicked every interactive element on every page (home, venue picker, new
event, dashboard, guests, invite flow, seat map, hold/confirm/decline,
check-in, general link, language toggle): **46/48 checks passed, zero console
errors, zero failed requests** — and the 2 failures were test artifacts (a
navigation race and a button-text regex), not product bugs. What Shady
experienced as "broken" was the lag: the 1.97 MB image blocking the page and
dev-mode compilation making every click feel dead. The full guest journey was
verified live end to end (see §3).

Two real UX bugs were found and fixed in the same pass:

| Bug | Root cause | Fix |
| --- | --- | --- |
| Errors were `alert()` popups (hold/confirm failures, dashboard assign/swap) and bare text in a few places | No error-display component existed | New `ErrorNotice` component (role="alert", icon + bold text + border — never colour alone) rendering WHAT happened, WHY, and WHAT to do next; `alert()` removed from the product |
| An unknown entry code was queued as "offline" and retried forever | The check-in catch block treated every failure as a network failure | 404 (unknown code) now shows a clear notice immediately and is never queued; only genuine network failures queue for offline sync |

### Issue 3 — Hardcoded venue photo
**Root cause:** the demo shipped three real venue photos as local files and
rendered them as banners on five screens. The organizer never chose them.
**Fix (see §2):** photos removed from the demo entirely; the venue is defined
by layout data + theme; a photo is an optional organizer-provided field.

### Issue 4 — Validation was defined but never wired in (found during the fix)
**Root cause:** `sanitize.ts` schemas (`tokenSchema`, `entryCodeSchema`,
`nameSchema`, `mealSchema`, `idSchema`) existed but **no route used them**.
Meal was not validated against the event's menu; event `date` was only
`z.string().min(1)`; check-in `scannedAt` was only `min(1)`. Three of the
schemas also **silently truncated** over-long input instead of rejecting it,
and `Date.parse` silently rolls an impossible date forward (Feb 30 → Mar 2).

### Issue 5 — SQL injection audit (found: structurally safe, now proven)
**Root cause check:** all 64 `.prepare()` calls use `?` placeholders — zero
string-concatenated SQL, so injection was already structurally impossible.
There was no test proving it. Now there is (`tests/injection.test.ts`).

---

## 2. What was fixed and how

### Performance
- **Photo removed from the demo.** `public/venues/{grand-hall.png,
  metropolitan-ballroom.jpg, garden-terrace.webp}` moved to
  `docs/reference-venues/` (design references only, never served). All three
  demo venues have `photo: null`; `ensureVenues()` clears demo photos from
  older databases. The twin map is drawn from layout data (`DEMO_LAYOUT` in
  `src/lib/events.ts`: T-01/T-02 VIP round near stage, T-03–T-08 round,
  T-09/T-10 long, stage top, dance floor centre, entrance bottom).
- **Organizer photo (optional, correct).** Upload route
  `POST/DELETE /api/venues/[id]/photo`: type allow-list (JPG/PNG/WebP), ≤2 MB,
  server-generated filename (`custom-<id>-<random>.ext`, no user input in the
  path — no traversal), client-side resize first (`src/lib/photo.ts`:
  createImageBitmap + canvas, max 1200 px, JPEG 0.82). Rendered only as a
  small `next/image` thumbnail (AVIF/WebP, lazy) the guest can tap — never a
  banner, never render-blocking. `sharp` installed so `next/image` works in
  production. No external link to any real venue anywhere.
- **Version polling.** New `GET /api/events/[id]/version` and
  `GET /api/invite/[token]/version`: an FNV-1a hash of the counts actually
  shown (guest status counts, approved count, seat status counts, meal counts,
  check-in count). Dashboard and invite flow poll the tiny version endpoint
  every 3 s and fetch the full payload only when it changes; polling pauses
  while the tab is hidden.
- **Seat map.** `SeatMap` + `SeatDot` memoised; glow removed from free dots
  (hover-only glow in CSS); touch targets 28 px → 36 px, dots 16 px → 18 px.
- **jsQR lazy.** Dynamic import, loaded only when the camera starts, then cached.
- **Fonts.** 20 → 14 `@fontsource` imports (dropped Pinyon Script, Jost,
  Cormorant italics). Fonts stay local; no CDN.
- **Home page.** Venue photo removed from event cards, replaced with a theme
  colour strip (venue theme bg/surface, gold border, venue name + gold dot).

### Venue picker (redesigned around the fix)
Each venue card now shows a **miniature twin map drawn from the layout data**
(the host sees the hall he is choosing: tables, stage, dance floor,
entrance) instead of a photo card, plus an optional photo-upload section.
The layout preview reuses the same `SeatMap` component and the same layout
data the booking engine uses — the layout IS the venue.

### Validation (client + server, zod)
- Every route now uses the `sanitize.ts` schemas: tokens (`tokenSchema`),
  entry codes (`entryCodeSchema`), names (`nameSchema`), meals (must be one of
  **this event's** `mealOptions`), dates (`eventDateSchema` — strict
  round-trip check, Feb 30 rejected), ids (`idSchema`, no control characters),
  notes (≤280).
- Schemas now **reject** over-long input with a clear error instead of
  silently truncating it (`cleanText()` strips markup without slicing;
  `sanitizeText()` keeps its slice only as a storage guard).
- Guest import partitions rows: valid rows save; invalid rows return as
  `skipped` with a reason and are shown to the host — nothing silently
  dropped, nothing half-saved.
- Client-side inline validation matches: event name/date (NewEventForm),
  empty paste, file type/size ≤5 MB (GuestManager), empty name (GeneralLinkForm).
- Unknown entry codes are not queued; bad files show the reason before any
  parsing; pasted-list rows that become empty after sanitising are reported,
  not dropped.

### Errors (WHAT / WHY / WHAT NEXT)
`alert()` is gone. `ErrorNotice` is used in InviteFlow (hold/confirm),
Dashboard (assign/swap), GuestManager (file/paste/save), GeneralLinkForm
(name/load), CheckInPage (unknown code / offline). Every error the user can
hit — expired hold, seat taken, invalid link, bad file, offline check-in,
rate limit, validation failure — shows what happened, why, and what to do
next, next to the action that failed. Hold expiry shows a hold-expired notice
in both the invite and confirm steps.

### SQL injection
Audit: 64/64 `.prepare()` calls parameterised. `tests/injection.test.ts`
fires `'; DROP TABLE guests; --` as a guest name, token, entry code and meal
and proves the tables survive and the payload is stored/displayed as
harmless literal text.

### Design (premium, light)
Warm ivory + wood + champagne gold identity kept (script/serif typography,
60-30-10). The venue picker shows the miniature twin map; the invite flow
keeps the approved 4-screen guest journey. Nothing added that costs weight.

---

## 3. Test results

### Unit tests — 39/39 pass
`npm test` — 6 files, 39 tests, 0 failures (was 27/27 before this fix;
12 new tests added).

| File | Tests | Covers |
| --- | --- | --- |
| `tests/booking.test.ts` | 12 | 5-min server hold, second hold refused, atomic confirm+book, decline/rejoin, assign/swap, suggestions |
| `tests/checkin.test.ts` | 5 | First scan, second scan returns original time, replay no-op, offline queue |
| `tests/parse-guest-list.test.ts` | 6 | Paste parsing (Arabic-Indic digits, phones, party size, groups) |
| `tests/security.test.ts` | 4 | Token randomness, entry-code alphabet, sanitise, rate limit |
| `tests/injection.test.ts` *(new)* | 5 | `'; DROP TABLE guests; --` as name/token/code/meal; markup-only name rejected |
| `tests/validation.test.ts` *(new)* | 7 | name/date/token/code/meal/id/note schemas incl. Feb 30 rejection |

### Concurrency — PASS
`npm run test:concurrency`: **24 simultaneous attempts on one seat →
exactly 1 winner, 23 losers, exactly 1 booking in the DB.**

### Production build — PASS
`npm run build`: 23 routes, First Load JS **103–123 kB** (was 103–156 kB;
check-in 156 → 112 kB).

### Live click test (production build, mobile 390×844) — 64/64 PASS
Playwright sweep against a fresh test database on the production build:
venue picker → create event → import guests (incl. a SQL-injection name) →
invite link → seat hold → confirm + meal → QR card → ICS valid → check-in →
second scan shows already-entered → decline → undo decline → general-link
registration → EN/AR toggle to RTL. Plus API-level validation checks
(bad date, oversized name, Feb 30, SQL token, meal not on the menu, malformed
entry code, empty general-link name, markup-only import row — all rejected
with 400; the markup-only row is skipped with a reason, not saved).
**Zero console errors, zero failed requests.**

### Polling — verified live
On the dashboard for 7 s: **version endpoint polled 2×, full event payload
fetched 1×** (the initial load only).

---

## 4. Measured production performance

Fresh browser, mobile viewport 390×844, production build
(`npm run build && npm run start`).

| Page | Before (first load) | After (first load) | Load | DOMContentLoaded | First paint |
| --- | --- | --- | --- | --- | --- |
| Home `/` | 2,419 KB (1,921 KB image, 361 KB script, 78 KB font) | **498 KB** (367 KB script, 78 KB font, 42 KB CSS, 0 KB images) | 942 ms | 87 ms | 296 ms |
| Venue picker `/events/new` | 2,897 KB (2,363 KB images) | **726 KB** (395 KB script, 189 KB document, 100 KB font, 42 KB CSS, 0 KB images) | 849 ms | 248 ms | 288 ms |
| Check-in `/checkin` | 639 KB (504 KB script) | **504 KB** (376 KB script, 78 KB font, 42 KB CSS) | 741 ms | 152 ms | 160 ms |

- **Home TTFB:** dev cold 3.65 s → **production 0.14 s**. Judge speed on the
  production build; dev mode compiles on demand and is always slow on first
  load. (This was the largest single cause of what Shady felt.)
- **First Load JS:** 103–123 kB across pages (gzip, as reported by the build).
- **Budgets (web.dev):** total page weight ≤1.5 MB — met (498–726 KB);
  JS ≤300 kB — met on First Load JS (103–123 kB gzip; uncompressed transfer
  is ~370–395 KB per page, mostly the shared React/Next runtime);
  CSS ≤100 kB — the decoded CSS files are larger (~184 KB + ~112 KB across
  routes, Tailwind + font declarations) but compress to well under budget;
  images ≤500 kB — met (0 KB on the measured pages; an organizer photo is
  capped at 1200 px / ~150–300 KB and lazy).
- **Known weight item:** the venue-picker document is 189 KB because the
  120-seat layout is serialised into the page (RSC payload). It is inside
  budget, but a compact layout serialisation would shrink it further — see
  §5.

---

## 5. Deployment checklist — what is ready, what is still missing

### Ready ✅
- [x] Production build passes; all pages return 200; zero console errors.
- [x] 39/39 unit tests, concurrency 24→1, injection tests, 64/64 live clicks.
- [x] Atomic booking (hold → confirm in one DB step), 5-min server hold,
  idempotent check-in (second scan returns the original time).
- [x] All inputs validated client + server; SQL injection structurally
  impossible and tested; rate limits on mutations; unguessable revocable
  tokens; per-event isolation.
- [x] Bilingual EN/AR with RTL; mobile-first (36 px touch targets).
- [x] QR entry card + ICS download; offline check-in outbox with sync.
- [x] Private-link and general-link modes; VIP reserved seats (gold crown);
  meal choice at confirmation; decline + rejoin.
- [x] Demo ships empty: Meridian Labs Annual Dinner, 120 seats, 0 guests,
  0 bookings. `npm run db:setup` re-seeds it.

### Still missing before a real public launch ⚠️
- [ ] **Host authentication / multi-host.** Today anyone who opens the
  dashboard URL can see and change everything. There is no login, no
  per-host isolation beyond the event id. **This is the biggest gap — do not
  put real guest data on a public URL before this exists.**
- [ ] **Hosting + domain + HTTPS.** No deployment target is chosen yet (see
  §6). The app runs on one Node process with a local SQLite file.
- [ ] **Database for hosted use.** `node:sqlite` is a single local file: no
  replication, no concurrent writers across instances, no managed backups.
  For a hosted deployment this should move to Postgres/Supabase (the code is
  written to be swappable — see README) with a backup procedure.
- [ ] **Rate limiting is in-memory.** It resets on restart and does not work
  across multiple instances. A hosted deployment needs a shared store
  (e.g. Redis/Upstash) or the platform's own limits.
- [ ] **Notifications.** No automatic WhatsApp/email reminders or guest
  updates. Today: link updates + host WhatsApp, manual.
- [ ] **Monitoring / error tracking / logging.** No alerting if the server
  goes down, no error tracker, no request logs beyond the console.
- [ ] **Real-device verification.** QR check-in by camera was tested by code
  only, not with a real camera; no test on a real mid-range phone (only
  headless Chromium at mobile viewport). Do a real-phone pass before launch.
- [ ] **Generated music** (approved earlier) is not implemented; **keep-apart
  seating rules** are deferred; **payments** are out of v1 by design.
- [ ] **Compact layout serialisation** for the venue picker (189 KB document
  — inside budget, but shrinkable).
- [ ] **Backup/restore procedure** for the SQLite file, documented and tested.

---

## 6. Decisions for Shady (not decided by Muse)

1. **Deployment target / hosting** — Vercel? A VPS? Supabase for the
   database? Not chosen. Recommendation: Vercel (or any Node host) + a
   managed Postgres (Supabase free tier) for the database, with the SQLite
   file kept only for local development. Needs his call because it decides
   cost and where the data lives.
2. **Fiverr gig pricing** — not decided; no prices invented.
3. **Generated music** — approved earlier, not implemented. It needs a
   decision on whether to ship it in v1 or keep the launch silent.
4. **Keep-apart seating rules** — deferred earlier; still deferred.
5. **Demo event name** — currently "Meridian Labs Annual Dinner". Keep it,
   or rename it to something neutral for the portfolio/gig?

---

## 7. What was NOT changed

Warm ivory + wood + champagne gold identity; EN/AR; 5-min server hold;
atomic booking; QR entry card; QR check-in with offline outbox; link modes;
VIP flow; the approved 4-screen guest journey and host dashboard. No
payments, no rooms, no licensed music, no photo/3D hall, no automatic
notifications — all still out of v1 by design.

**Files changed in this fix:** `src/lib/types.ts`, `src/lib/venues.ts`,
`src/lib/events.ts`, `src/lib/sanitize.ts`, `src/lib/api.ts`,
`src/lib/photo.ts` (new), `src/lib/i18n.ts`, `src/components/SeatMap.tsx`,
`src/components/Dashboard.tsx`, `src/components/InviteFlow.tsx`,
`src/components/NewEventForm.tsx`, `src/components/GuestManager.tsx`,
`src/components/GeneralLinkForm.tsx`, `src/components/CheckInPage.tsx`,
`src/components/ui.tsx`, `src/app/page.tsx`,
`src/app/events/new/page.tsx`, `src/app/api/events/route.ts`,
`src/app/api/events/[id]/route.ts`,
`src/app/api/events/[id]/guests/route.ts`,
`src/app/api/events/[id]/guests/[guestId]/route.ts`,
`src/app/api/events/[id]/assign/route.ts`,
`src/app/api/events/[id]/seating/route.ts`,
`src/app/api/invite/[token]/route.ts`,
`src/app/api/invite/[token]/hold/route.ts`,
`src/app/api/invite/[token]/confirm/route.ts`,
`src/app/api/invite/[token]/decline/route.ts`,
`src/app/api/invite/[token]/rejoin/route.ts`,
`src/app/api/invite/[token]/ics/route.ts`,
`src/app/api/invite/general/[eventId]/route.ts`,
`src/app/api/checkin/route.ts`, `src/app/api/checkin/sync/route.ts`,
`src/app/api/venues/[id]/photo/route.ts` (new),
`src/app/globals.css`, `next.config.ts`, `package.json` (sharp),
`tests/injection.test.ts` (new), `tests/validation.test.ts` (new),
`README.md`, `REPORT.md` (this file).
Demo photos moved: `public/venues/*` → `docs/reference-venues/`.
