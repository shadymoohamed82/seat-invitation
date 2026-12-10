# Seat Invitation System

A cinematic invitation where each guest picks their seat in seconds — and the
host watches the hall fill live.

**One booking engine, many occasions.** The engine books anything reserved on
a map (seat, table, room). The first interface is an event invitation: the
guest opens a private link, sees the invitation, picks a seat on a twin map
drawn from the venue's layout data, confirms with a meal choice, and gets a QR
entry card. The host creates the event, imports the guest list, and runs the
night from a live dashboard with QR check-in.

This is a **portfolio piece + Fiverr gig** — real, clean, production-quality
code, not a demo mockup. It is built to be sold many times: buyer requests
(theme, invitation text, meal options, RSVP questions, event type, seat-count
rules, reminder text) are **configuration, not code changes**.

## Demo state

The seeded event is **Meridian Labs Annual Dinner** — 120 seats, tables
T-01…T-10 (8 round tables of 10 + 2 long tables of 20), 2 meals
(Meat / Vegetarian) — with **12 sample guests** (8 confirmed with
booked seats, 4 awaiting reply), so visitors see the hall filling.
The host perspective comes first.

## Quick start

```bash
npm install
npm run db:setup   # seeds the demo event (empty hall)
npm run dev        # http://localhost:3000 (Turbopack — fast)
```

**Judge the speed on the production build, not dev.** Dev mode compiles on
demand and is always slower on first load; production is the real product:

```bash
npm run build
npm run start      # http://localhost:3000
```

Useful commands:

```bash
npm test                # vitest — 852 passed, 4 skipped, 92 files (v2.16.2)
npm run test:concurrency # 24 parallel processes on one seat → exactly 1 winner
npm run db:repair       # check + repair v1 hall layouts in the database (prints every event's status)
npm run verify:screens  # screenshot every screen at 1280/390 px + check the map in the real browser
```

## Current state — v2.16.2 (December 2026)

Architecture round complete + hardening round (v2.13–v2.16.2).
Tests 852 passed / 4 skipped (92 files), build green, concurrency
24→1. What shipped since v2.7: the async data layer (v2.10, real
`pg` Pool, sync bridge deleted), host accounts + auth (v2.11,
hand-rolled DB sessions, optional and additive — secret links,
recovery codes and deputies keep working), Postgres atomic-counter
rate limiting (v2.9, migration 004 BIGINT hotfix), versioned
migrations with checksums (v2.9, deploy-time only), backup/restore
covering all 19 product tables (v2.14.2), migration advisory lock
(v2.14.1), cross-event FK constraints (migration 010, v2.14),
booking guest-row lock (v2.15), privacy-scoped event listing
(anonymous sees the demo only, v2.13), `Referrer-Policy:
no-referrer` (v2.15.1), log redaction backstop (v2.15.2), atomic
event creation (v2.16), CSV formula neutralisation (v2.16.2).
Short version: `CHANGELOG.md` (through v2.16.3). Full version (decisions,
tradeoffs, live proof): `REPORT.md` §v2.7–§v2.16.3. Architecture:
`ARCHITECTURE.md`. Security: `SECURITY.md`. Deployment:
`DEPLOYMENT.md`.

## v1.1 — Hall-map fix + premium review (December 2026, evening)

Shady opened the fixed v1 and found the seat map visually broken — the
tables overlapped into a pile of dots. The full story, root causes with
numbers, and measured results are in `REPORT.md` (v1.1 section). Summary:

- **The map is clean now.** The layout lives in one place,
  `src/lib/layout.ts` (coordinates + geometry + a `checkLayout` function);
  long tables T-09/T-10 stand **vertically** on the far sides (they were
  drawn 34% wide and horizontal, hanging 12% off the canvas and on top of
  the round tables), round tables shrank to 15% with a tighter orbit, the
  dance floor is bigger. `tests/layout.test.ts` proves zero overlaps at
  560/358/326/256 px map widths — and proves the old layout fails the same
  check. `npm run verify:screens` also checks every table's real bounding
  rectangle in the browser.
- **Existing databases repair themselves.** `repairLegacyHallLayouts()`
  runs on first open after the update and re-applies the corrected
  coordinates by label — guests keep their exact seats. `npm run db:repair`
  prints every event's layout status.
- **A tap can't pick the wrong seat anymore.** Dots and tap targets size to
  the rendered map width (18 px dots on desktop, 14/12 px on phones); the
  old fixed 36 px target covered neighbouring seats' centres on phones.
- **Check-in and VIP explain themselves** in one line (EN + AR): door
  check-in is "guests show the QR card, you scan it with your phone";
  VIP is "you reserve their seat for them". The general-link page shows
  "this link is closed" before the form instead of failing after submit.
- **The host's Approve button now works.** Unapproved general-link guests
  cannot hold or book (`NOT_APPROVED`); their invitation shows a waiting
  room that updates live when the host approves.
- **Dev is fast:** `npm run dev` uses Turbopack (ready in 2.3 s, warm pages
  83–140 ms). Production first-load: home 206 KB / ~380 ms, dashboard
  85 KB / ~65 ms, check-in 8 KB / ~90 ms.
- **51/51 tests, `tsc --noEmit` clean, visual harness PASS.**

## v1.2 — REVIEW-v1.2 fix round (December 2026, night)

Shady's full audit (REVIEW-v1.2.md) plus two decisions: the venue
changes the **shape**, not just the theme; host auth is a **secret link
first** (accounts later). Full story, root causes and measured results
are in `REPORT.md` (v1.2 section). Summary:

- **Two hall shapes.** Round tables (existing) + **cinema rows A–H**
  (16 seats each, 128 total, VIP rows A–B with crowns, centre aisle,
  STAGE + main screen). Both live in `src/lib/layout.ts` with
  `checkLayout()` + tests proving zero overlaps. New venue **The Summit
  Hall** (cinema, dark theme); the picker draws each venue's real shape
  and says in plain text what it changes. Cinema works end to end
  (host + guest + check-in). The Meridian Labs demo event stays round.
- **Host secret link.** Every event gets an unguessable 256-bit host
  secret; only its SHA-256 hash is stored. The host link
  `/events/<id>?host=<secret>` is shown once at creation; without it
  the dashboard/guests/settings show a Host Gate, and management APIs
  return 403. Regenerable from the dashboard (old link dies
  immediately). Guest links are unchanged. Full accounts are the next
  step, not this one.
- **Settings UI.** `/events/<id>/settings`: name, date, meal options
  (EN + Arabic per option), invitation text, RSVP questions, theme —
  changeable after creation, no code.
- **Links panel fixed.** "Private per guest" now shows the per-guest
  links inline (name, Copy, WhatsApp); "One general link" shows the
  link + copy + open/close inline.
- **Remind is honest now.** It never sent anything — it only stamped a
  timestamp. The UI says so and the button opens WhatsApp with a ready
  message instead.
- **P1-1–P1-7 all fixed:** save count excludes invalid rows, paste help
  wraps with an example, venue/meal names translate in AR, disabled
  buttons say why, guest back link is "Back to invitation", waiting
  room shows event details + live state, home cards keep date+time on
  one line.
- **Clean-code pass.** Dashboard 623 → 431 lines + 9 focused section
  files; InviteFlow 683 → 398 lines + 5 step files. No behaviour
  change — tests, build and the visual harness are green after the
  split.
- **After `git pull` (v1.2):** no DB step needed — the new columns
  migrate on first open. Existing events get a host link from the
  dashboard ("Create a host link") the first time you open them.

## v1.3 — Design & polish: two-step picker, luxury restyle, dark mode (December 2026, night)

Visuals, effects and copy ONLY — no logic, structure or API change.
Full story and measured results are in `REPORT.md` (v1.3 section).
Summary:

- **Two-step venue picker.** Step 1 — the shape: exactly two cards,
  "Round tables" next to "Cinema rows", each with its real map and ONE
  line saying what it changes. Step 2 — the look: Black & gold /
  Garden / Grand, each with ONE line saying what it changes. The
  round preview is the Grand Hall (the classic dinner look) — the
  first build showed a dark map because the database happens to return
  the Metropolitan Ballroom first; fixed, and the matching shape card
  now carries the gold ring so the current choice is visible.
- **Modern luxury restyle.** Gold is an accent only: the primary
  button is now deep ink with ivory text and a hairline gold border
  (was a gold gradient). Heavier guest names, bigger monogram seal,
  soft shadows on map and cards, 8pt spacing. Dashboard numbers are
  now sans bold with tabular figures — Cormorant's 1 and 0 read as I
  and O.
- **Dark mode, done properly.** `next-themes` 0.4.6 (installed via
  npm): toggle light → dark → system next to the language toggle on
  every header, system preference respected, choice persisted, no flash
  on first paint. Every venue theme derives a dark palette (gold
  lightened 12%, burgundy lightened 30%); 26 new tests prove WCAG AA
  contrast for every venue. Screenshots caught the QR ticket going
  invisible in dark mode — it now stays white in both modes, as a
  paper ticket should.
- **Effects:** hover + focus states on everything clickable (2px gold
  focus outline), selected/held seats get the same gold ring + glow,
  skeleton loading instead of blank space on dashboard / invitation /
  settings / general-link, `prefers-reduced-motion` respected.
- **Every element explained:** map hint ("Tap a gold seat to hold
  it…"), suggestions explainer, empty states that say what will
  appear, disabled buttons that say why (check-in, host gate, create,
  save).
- **Copy + one date format:** every word reviewed EN + AR; all dates
  and times come from one place now — "Friday, March 12, 2027 ·
  07:00 PM" everywhere.
- **Verified:** 98/98 tests (was 72/72; +26 dark-contrast tests),
  build passes (30 routes), light AND dark harness runs PASS (no
  overlaps, no overflow, no console errors). First loads: home
  216 KB, dashboard 105 KB — +8 KB / +3 KB over the v1.2 budgets,
  entirely the cost of next-themes (honest note in REPORT.md §v1.3).
  Dark mode adds ~1 KB. All 68 screenshots (light + dark, EN + AR)
  in `verify/v1.3-design/` were read, not just generated.
- **After `git pull` (v1.3):** `npm install` (once — next-themes is
  new), then `npm run build` → `npm run start`. No DB step needed.
  Blocked by the fixed rules (for Shady to decide): a two-tap VIP
  assign (select → confirm) would change the flow's logic, so the
  dashboard VIP flow stays one-tap; the ring shows on the guest's
  held seat. **Done in v1.4 below** — the no-logic rule is lifted for
  product rounds.

## v1.4 — Product round: duplicate, calendar language, two-tap VIP, check-in scoping, meal repair (December 2026, night)

- **Duplicate a finished event.** A **Duplicate** button on a
  finished event's card and dashboard opens a review screen: what the
  copy takes (venue shape + theme, meals EN+AR, invitation text,
  questions, link mode, seat cap), a new name and a new date — both
  empty, the date highlighted — and a checkbox to bring the guest
  list too (names only, nobody booked). The copy never carries
  bookings, holds, check-ins, statuses, tokens, entry codes, the old
  date, the old name, or the host secret (a fresh one is generated);
  the service refuses an empty name, an unreadable date, and a past
  date, so a copy can never go live saying last year's date. Events
  show **Upcoming / Finished** on their cards, derived from the date.
- **Calendar in the guest's language.** The `.ics` file and the
  Google Calendar link are built in the guest's language — Arabic
  guests get `كود الدخول:` and the Arabic venue name.
- **Two-tap VIP assign.** Tapping a seat only selects it (gold ring);
  **Reserve this seat** confirms. Nothing is assigned until confirm.
- **Check-in, scoped not gated.** `/api/checkin` stays entry-code
  based on purpose: host-gating it would strand the offline outbox
  and break the second phone at the door. Instead the dashboard
  links to `/checkin?event=<id>`, the door page names its event, and
  scans (live and queued) only work for that event's codes.
- **Old events with English-only meals** are repaired on open: the
  built-in Arabic defaults fill blank fields only, never host-entered
  names.
- **Verified:** 124/124 tests (was 106/106; +7 duplicate, +5
  calendar, +3 meal repair, +3 check-in scoping), build passes,
  concurrency 24→1, light AND dark harness runs PASS (no overlaps,
  no overflow, no console errors). Screenshots in `verify/v1.4/`
  (88 PNGs, EN + AR, light + dark). See `REPORT.md` §v1.4 for the
  per-item who-it-serves and the check-in gating decision.
- **After `git pull` (v1.4):** `npm run build` → `npm run start`.
  No `npm install`, no DB step needed.

## v1.5 — REVIEW-v1.4 fix round: every audit finding (December 2026, night)

The full-system audit (`REVIEW-v1.4.md`) found 2 P0s, 7 P1s and 4 P2s.
All 13 are fixed here — no new features.

- **P0-1: the language toggle works on the guest invitation.** The
  monogram seal's `-mt-8` pulled the hero over the header, so the
  toggle sat under it and could not be tapped (1280 and 390). The
  overlap is gone, and the harness now CLICKS the toggle on the
  invitation at 390px on both hall shapes and asserts `dir` flips.
- **P0-2: the cinema dashboard reads in light mode.** Every card on a
  venue-themed page now uses the venue's `surface` instead of fixed
  white — ivory text on white read at ~1.4:1 on Summit Hall. A new
  `tests/light-theme.test.ts` (20 tests) proves ink-on-surface ≥ 4.5:1
  for EVERY venue's native light theme (the v1.3 tests only covered
  derived dark palettes — that is how it slipped through).
- **P1: honest empty states** ("No guests yet — add guests first."),
  **empty new-event form** (no demo name/date), **one theme toggle**
  on the general-link page, **the decided home headline** ("The
  invitation that seats itself." + subline), **"Showing 20 of 27" +
  Show all** for Still waiting (verified in the browser),
  **"THE REAL PLACE" eyebrow dropped**, **guest counts on home cards**
  (with proper Arabic plurals).
- **P2: "Dashboard · Live"** (no double LIVE), **self-link removed**
  from the dashboard bottom, **visible English/Arabic labels** on the
  meal inputs (new-event form + Settings), **VIP label associated**
  with its select for screen readers.
- **Verified:** 147/147 tests (was 124; +20 light-theme, +3
  guest-count), build passes, concurrency 24→1, light AND dark
  harness runs PASS (no overlaps, no overflow, no console errors).
  70 screenshots in `verify/v1.5/` (EN + AR, light + dark). See
  `REPORT.md` §v1.5 for the per-finding root causes.
- **After `git pull` (v1.5):** `npm run build` → `npm run start`.
  No `npm install`, no DB step needed.

## December 2026 fix — what changed and why

Shady ran v1 on his laptop and reported three things: it was very slow and
laggy, many things did not work when clicked, and he did not want a hardcoded
venue photo. The diagnosis (measured on the production build, not guessed)
found the real causes and every one is fixed and verified — see `REPORT.md`
for the full deployment-readiness report, root causes, and numbers.

**Performance (measured, production build, mobile 390×844, fresh browser)**

| Page | Before | After |
| --- | --- | --- |
| Home (first load) | 2,419 KB (1,921 KB image) | **498 KB** (0 KB images) |
| Venue picker (first load) | 2,897 KB (2,363 KB images) | **726 KB** (0 KB images) |
| Check-in (first load) | 639 KB (504 KB script) | **504 KB** (376 KB script) |
| First Load JS (all pages) | 103–156 kB | **103–123 kB** |

What made it fast:

- **No hardcoded venue photo anywhere in the demo.** The 1.97 MB `grand-hall.png`
  (and the other demo photos) moved out of the served bundle to
  `docs/reference-venues/` (design references only). The demo venue is defined
  by layout data alone; the twin map is drawn from that data. A photo is an
  optional organizer-provided field: client-side resize (max 1200 px, JPEG
  0.82), server-validated (type allow-list, ≤2 MB, server-generated filename,
  no user input in the path), served with `next/image` (AVIF/WebP, lazy) as a
  small thumbnail — never a banner, never render-blocking.
- **Polling that only fetches what changed.** The dashboard and invite flow
  poll a tiny `/version` endpoint (FNV-1a hash of the counts that are shown)
  every 3 s and re-download the full payload only when the version changes —
  and pause while the tab is hidden. Verified live: 2 version polls in 7 s,
  1 full fetch.
- **Seat map that does not re-render 120 dots every 3 s.** `SeatMap` and
  `SeatDot` are memoised; the blurred glow was removed from free seats
  (hover-only glow in CSS). Dots and tap targets size to the rendered map
  width so a tap never picks the wrong seat (see v1.1 above).
- **`jsQR` loads only when the camera starts** (dynamic import) — check-in
  First Load JS fell from ~156 kB to 112 kB.
- **Fonts trimmed** from 20 `@fontsource` imports to 14 (unused Pinyon Script,
  Jost, Cormorant italics removed); fonts stay local, no CDN.
- **Dev ≠ prod.** The dev server's cold home TTFB was 3.65 s (on-demand
  compilation); production is 0.14 s. Shady ran `npm run dev` — the fix makes
  the *production* build the thing to judge, and the README now says so.

**Broken interactions — the click test**

A Playwright sweep clicked every interactive element on every page (home,
venue picker, new event, dashboard, guests, invite flow, seat map,
hold/confirm/decline, check-in, general link, language toggle). Result:
**64/64 checks passed, zero console errors, zero failed requests** — after
the fixes. The two failures in the first sweep were test artifacts (a
navigation race and a button-text regex), not product bugs. The earlier
"many things broken" was the dev-mode lag + the 1.97 MB image blocking the
page, not broken handlers: every handler works.

**Validation — every input, client AND server (zod)**

- All `sanitize.ts` schemas (`tokenSchema`, `entryCodeSchema`, `nameSchema`,
  `mealSchema`, `idSchema`) are now **wired into every route** — they were
  defined but unused before. Meal must be one of the event's own options;
  event dates must be real dates (Feb 30 is rejected — `Date.parse` silently
  rolls it to Mar 2, so the schema round-trips the components); entry codes
  must match the printed format; tokens must match the real format.
- Over-long input is **rejected with a clear error, never silently
  truncated** (the old schemas sliced names/notes to fit).
- Guest import partitions rows: valid rows save, invalid rows are returned as
  `skipped` with a reason and shown to the host — nothing is silently dropped.
- Client-side inline validation matches (event name/date, empty paste, file
  type ≤5 MB), with the message under the field.

**SQL injection — structurally impossible, tested**

All 64 `.prepare()` calls use `?` placeholders — zero string-concatenated SQL.
`tests/injection.test.ts` fires `'; DROP TABLE guests; --` as a guest name, a
token, an entry code and a meal, and proves the tables survive and the payload
is stored/displayed as harmless literal text.

**Every error says WHAT, WHY, and WHAT NEXT**

`alert()` is gone from the product. Every error the user can hit (expired
hold, seat taken, invalid link, bad file, offline check-in, rate limit,
validation failure) renders an inline `ErrorNotice` (role="alert", icon + bold
text + border — never colour alone) with three parts: what happened, why, and
what to do next. Unknown entry codes are no longer queued as "offline" — a
wrong code says so immediately instead of retrying forever.

**Professional guidelines each decision follows**

- **NN/g error-message guidelines** (nngroup.com/articles/error-message-guidelines/):
  plain language, precise description, constructive advice, close to the
  source, redundant indicators (icon + text + border), preserve user input,
  no blame words; Nielsen heuristic #9 (help users recognise, diagnose and
  recover from errors).
- **NN/g form validation**: inline validation after the field is finished,
  message below the field, specific actionable messages, visible labels not
  placeholders, never colour alone.
- **OWASP SQL Injection Prevention + Query Parameterization cheat sheets**:
  parameterized queries everywhere; allow-list validation; reject invalid
  input instead of silently cleaning; never return raw DB errors.
- **web.dev performance budgets**: LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1; total
  page weight ≤1.5 MB, JS ≤300 kB, CSS ≤100 kB, images ≤500 kB. Measured:
  every page is 498–726 KB total, First Load JS 103–123 kB (gzip).
- **UX EASY bar**: a guest books their seat in seconds without thinking; the
  host sees everything at a glance. Every screen touched was checked against
  that bar.

**Design — premium, light**

Warm ivory + wood + champagne gold identity kept (script/serif typography,
60-30-10). The venue picker now shows a miniature twin map drawn from the
layout data — the host sees the hall he is choosing — instead of a photo
card. Beauty and lightness together: nothing added that costs weight.

Node 24+ is required (`engines` in `package.json`): the local store
is Node's built-in `node:sqlite`, which needs no flag since 22.13
but still prints an experimental warning on Node 22 — and the CI
workflow pins Node 24, local dev runs 24.22.1, production (Vercel)
runs Node 26.x. The build script caps
Node's heap at 1.5 GB (`NODE_OPTIONS=--max-old-space-size=1536`) so it stays
inside small VMs.

## What is in v1

**Host**

- Venue picker — 3 venues defined by **layout + theme** (tables, stage, dance
  floor, entrance; warm ivory + wood + champagne gold for the demo). A venue
  photo is **optional and organizer-provided only**: the organizer can upload
  one photo when creating the event; it is resized on his device, stored
  locally, and shown as a small `next/image` thumbnail guests can tap — never
  a banner, never a hardcoded stock photo, **no external link to any real
  venue anywhere**. The invitation, seat map and entry card take their colours
  and fonts from the venue the host picks — the identity follows the place.
- Create event (name, date, venue, meal options).
- Guest-list import — paste messy text (copied from WhatsApp/Notes) or upload
  Excel, then a **review screen** (edit names/seat counts, drop rows, fix
  warnings) before saving. The parser is deterministic: Arabic-Indic digits,
  phone stripping, bullets/numbering, party size from `(4)` / `x4` / `, 4` /
  `4 people`, groups after `|`. Anything it cannot read is flagged, never
  silently dropped.
- Live dashboard (polls every 3 s) — invited / confirmed / declined /
  pending, attendance %, live hall map, meal counts, non-responders with a
  Remind button.
- Link mode — private link per guest, or one general link that spreads (asks
  the guest for their name first; the host approves/removes them in the
  dashboard, with a seat cap and a close switch).
- VIP assign — the host books a seat for a VIP in advance; the guest's link
  shows the reserved seat and they only confirm + choose a meal.
- Seat swap + one-click seating suggestions (fill the emptiest tables first,
  keep a party together on one table).

**Guest**

- Cinematic invitation (monogram seal, script event name, date/time, guest
  name), EN | عربي toggle.
- Hall twin from above — drawn from the venue's layout data (a photo is
  an optional organizer-provided thumbnail, never a banner).
  Seat colours: glowing gold = available, deep burgundy = booked, gold
  crown = VIP reserved.
- 5-minute server-timed hold, then confirm + meal choice + optional note
  (e.g. allergies).
- QR entry card + Add to Calendar (Google link + downloadable `.ics`).
- “Can't make it” path, with an undo (“Actually, I'll come”).

**Event day**

- QR check-in — camera scan (jsQR) or typed entry code. A second scan shows
  the **original entry time** and never double-counts.
- Works on weak venue Wi-Fi: scans are queued in a device outbox
  (localStorage) with a client-generated operation id and sync automatically
  when connectivity returns.

## The hard problems — and the documented best practice used

### 1. A seat can never be double-booked

A database transaction **alone** does not prevent the race: two requests can
both read “free” before either writes. The fix, implemented in
`src/lib/booking.ts`:

- **Conditional UPDATE** — the check and the write are one SQL statement
  (`UPDATE seats … WHERE status = 'FREE' OR (status = 'HELD' AND
  hold_expires_at <= now)`). The loser matches zero rows and fails. There is
  no window between check and write.
- **UNIQUE constraint** on `bookings.seat_id` — belt and braces: even a future
  code bug cannot create two bookings for one seat.
- **Single-writer serialisation** — SQLite `BEGIN IMMEDIATE` in
  `db.withTransaction`, so the whole hold→confirm sequence is atomic even
  across separate processes. On Postgres the guest's row is locked
  (`SELECT … FOR UPDATE` in `lockGuestRow`, v2.15) and the guest's
  party size + status are re-read inside the transaction, so a
  decline that committed a moment earlier can never be missed and a
  party count can never be read stale.
- Confirm + book happen in **one transaction**: every held seat becomes booked
  together with the meal choice, or nothing does. The server clock times the
  5-minute hold; the client never decides it.

Proven, not asserted: `npm run test:concurrency` fires **24 separate
processes** at the same seat at the same time (separate processes = separate
SQLite connections, the way real parallel HTTP requests arrive). Result:
**exactly 1 winner, exactly 1 booking in the database.**

### 2. Offline QR check-in

Researched pattern (outbox + idempotency), implemented in
`src/lib/checkin.ts` + `src/lib/checkin-queue.ts`:

- Every scan carries a **client-generated operation id**. The server claims
  it before applying anything, so a retried scan is a no-op.
- Two layers: (1) raw id dedup on `operation_id`; (2) **semantic
  idempotency** — check-in is a state transition, so a second scan returns
  the original entry time instead of counting twice.
- The scan is judged against **when it happened** (`scanned_at`, the device's
  clock at scan time), not when it arrived — a queued scan from 19:02 counts
  at 19:02 even if it syncs at 19:20.
- Batch sync reports **per-event** accepted/rejected results, never
  all-or-nothing.

### 3. Rate limiting

Postgres atomic counters (`src/lib/rate-limit.ts`, table
`rate_limit_counters`, v2.9; `window_start` is BIGINT since the
v2.9.1 hotfix): one `INSERT … ON CONFLICT … RETURNING` statement
claims the window, so the check is a single atomic step, not three
statements. Booking 20/min, check-in 60/min, import 10/min, read
120/min, auth 10/min, authEvent 5/min per client identity.
Rejected with **429 + `Retry-After`**. Abuse-sensitive presets
(booking / check-in / auth / authEvent) are fail-closed when the
database is unreachable; import / read fall back to a per-instance
in-memory limiter so the public site stays readable during an
outage. The old `rate_limit_hits` table is deliberately kept (backup
compatibility) but no longer drives limiting.

### 4. RTL layout

`lang` and `dir` are set on `<html>` **server-side** from a cookie (never in
a `useEffect`, or the page visibly flips). Spacing/position use Tailwind
**logical utilities** (`ms-`/`me-`/`ps-`/`pe-`/`text-start`), never physical
ones (`ml-`/`pl-`/`text-left`). Flex/grid rows flip automatically with `dir`.
Numbers, codes and the QR stay LTR. See `src/lib/i18n.ts` and
`src/components/LanguageProvider.tsx`.

### 5. Security

- Invitation tokens: 32 random bytes (256 bits), base64url — unguessable,
  revocable (the host can regenerate one). Entry codes use an unambiguous
  alphabet (no 0/O, 1/I) and are unique per guest.
- Every user value is sanitised server-side (`src/lib/sanitize.ts`: script/
  style blocks removed including content, markup stripped, control
  characters removed, length caps) and validated with zod on every API route.
- The server validates every booking: party-size limit, valid unexpired
  hold, per-event isolation. **The client is never trusted.**
- No secrets in client code. The database file is the only secret-adjacent
  thing, and it never leaves the server.

## Stack — and the Prisma pivot

**Planned:** Next.js App Router + TypeScript + Tailwind + Prisma + SQLite
(local) → Supabase/Postgres (production).

**Built:** Next.js 15 + React 19 + TypeScript + Tailwind 3 + **Node 24's
built-in `node:sqlite`** (no ORM). The pivot is deliberate, not silent:

- `@prisma/engines` downloads native engine binaries in a postinstall step,
  and that download is reset by this environment's egress proxy on every
  attempt (ECONNRESET) — Prisma cannot install here at all.
- `node:sqlite` needs zero native downloads and zero postinstall code.
- The service layer depends only on small repository functions
  (`src/lib/db.ts`, `src/lib/events.ts`, `src/lib/booking.ts`, …), so
  swapping the store for Postgres later is a contained change — the
  booking engine's conditional-UPDATE pattern maps 1:1 to Postgres.

**Postgres — shipped and live (Phase 2, 2 December 2026; async
rewrite v2.10, 3 December 2026):** production runs on raw **`pg`**
(no ORM, no Prisma — Prisma still cannot install here, and raw `pg`
needs no native downloads). The store is chosen by environment:
`DATABASE_URL` set → Postgres (Neon pooled endpoint, pool max 2 per
serverless instance); unset → `node:sqlite` local dev, exactly as
before. The dialect translation lives in the adapter
(`src/lib/db.ts`): `?` → `$1, $2…`, `INSERT OR IGNORE` →
`ON CONFLICT DO NOTHING`, `BEGIN IMMEDIATE` → `BEGIN` on a
checked-out pool client. The service layer is untouched (except
`events.ts`, which gained an optional fixed `id` for the demo
seed). INTEGER 0/1 columns are kept for booleans on both stores, so
params and reads behave identically; `pg.types.setTypeParser(20,
parseInt)` keeps `COUNT(*)` a number. The first async implementation
used a sync bridge (`src/lib/pg-bridge.ts`, worker thread +
`Atomics.wait` — one instance served requests serially while waiting
on the database); v2.10 replaced it with a full async rewrite, the
bridge was deleted, and concurrent requests now run concurrent
queries on different pooled connections. First boot on an empty
production database seeds the Meridian Labs demo event with a fixed
id (`DEMO_EVENT_ID`); `POST /api/demo/reset` restores it (Vercel
Cron daily at 02:00 UTC + a "Reset demo" button on the demo
dashboard, both host-secret or `CRON_SECRET` gated). Verified with
`tests/postgres.test.ts` on `pg-mem` — see "Tests" below.
**Live verification against real Neon is DONE (2 December 2026): the
site is live at https://seat-invitation.vercel.app — see
`REPORT.md` §v2.1 for the full live end-to-end check (create event →
import guest → hold → confirm + meal → QR check-in, second scan shows
entry time, demo reset 401 without credentials).** The `CRON_SECRET`
gap from v2.1 is RESOLVED (set 2 December 2026, production,
encrypted — see `DEPLOYMENT.md`): the daily cron authenticates its
reset, verified live (with the secret → 200, without → 401).

**v2.2 — demo explore mode (2 December 2026):** the demo dashboard,
guests and settings open for ANY visitor without a host secret
(`isHostRequest` returns true for the demo event id only; non-demo
events still gate + 403). The home page has a "How it works" strip
with the host's five steps and an "Explore the demo as host" entry.
`DELETE /api/events/[id]` (host-gated) removes an event and
everything in it, with a two-tap confirm in Settings. The demo
re-seeds itself when missing, and a one-time startup cleanup deletes
the two "Live Verification Dinner" scratch events from the v2.1 live
check. See `REPORT.md` §v2.2.

**v2.3 — Custom Venue (2 December 2026):** the host describes the
place in free text (English or Arabic) and the site draws the hall
twin map from it — deterministic parser (`src/lib/parse-venue.ts`,
no AI), generator under the same `checkLayout` gate
(`src/lib/custom-venue.ts`), review screen with understood/assumed
marks, tap-to-correct editor (stepper, VIP toggle, nudge, row,
two-tap delete, add table, reset), and a server-side map lock after
the first booking. A custom venue is a real venue row (`layout_json`
+ `is_custom`), carried free by Duplicate. Photos are stored **in the database as data URLs**
(`venues.photo`) — the Vercel Blob free tier fits (Hobby: 1 GB
storage, 10 GB transfer/month), but no Blob store exists on the
project yet, so the plan's DB fallback ships and the Blob switch is
one file (`src/lib/photo-storage.ts`). The "Saved halls" picker entry
from this round was removed in v2.4 (the halls are hidden from the
picker; see §v2.4 — host accounts have since shipped in v2.11, but
the picker still shows built-ins only). See `REPORT.md` §v2.3.

**v2.4 — Shady's live-test fix round (2 December 2026):** Shady tested
the live site himself and ranked 8 issues — all fixed. (1) **Party
size:** the backend already held N seats, but the guest UI confirmed
after the first hold; a guest now taps N seats with a progress line
("1 of 2 seats held") and confirms all N; `PARTY_LIMIT` is enforced
server-side and a VIP-assigned seat counts toward the party.
(2) **Truthful zero line:** "No one has checked in yet" instead of
"The hall is filling up" at 0 arrivals. (3) **Host link at the top:**
after creation the host-link panel (with a bold "shown once" warning)
is a success screen at the top of the page, not the bottom of the
form. (4) **Saved halls hidden (reverses the v2.3 decision):** custom
venues no longer appear in the picker for anyone — reachable only via
Duplicate; the v2.3.1 startup cleanup stays
as a safety net. (The v2.4 wording said "until host accounts exist";
host accounts have since shipped in v2.11, but the picker still
shows built-ins only — re-enabling saved halls is a future
decision, not done.) **v2.4.1 correction:** the first v2.4 fix only
removed the "Saved halls" section — the live proof caught the custom
hall still rendering as a selectable card in the main picker (and its
name in the page payload). The picker list is now built-ins only,
server-side (`listBuiltInVenues`), plus a second filter in the form.
See `REPORT.md` §v2.4.1. (5) **Deleted events:** `deleteEvent` writes a
tombstone (`deleted_events` + `deleted_event_invites`) in the same
transaction, so invite / ICS / version / general-link / public /
dashboard surfaces answer **410** "This event was deleted by the
host" instead of a generic error; unknown tokens still 404.
(6) **Counters:** Confirmed now counts CONFIRMED + ARRIVED so the
four cards sum to Invited, and `attendancePct` is redefined from a
confirmation rate to true attendance (arrived/invited) — stated
explicitly in `REPORT.md` §v2.4. (7) **Serif digits:** a `SansDigits`
component puts every Latin digit in sans tabular; the harness now
fails on any serif-rendered digit. (8) **Check-in page, assessed
not changed:** the entry code IS the credential — proven: the
no-secret event GET returns no names/stats, and the check-in bucket
fires 429 exactly at 60/min; a door PIN would be a shared secret
that breaks the offline outbox. See `REPORT.md` §v2.4. Live-verified
2026-12-02: 2-seat flow, hold expiry (seat released after the full 5
minutes and re-booked), decline → rejoin, counters after 2 check-ins
(cards sum to Invited, attendance 100%), 2nd scan already-entered
with the same time, deleted-event 410s on every surface, QR decoded
with jsQR from a live entry code (a physical phone camera remains
the only true test). **v2.4.2 / v2.4.3:** two orphaned live-test
events (a lost host secret, then a crashed verification run) removed
by tight startup cleanup rules. See `REPORT.md` §v2.4 live
verification, §v2.4.2, §v2.4.3.

**v2.5 — Shady's second live-test fix round (2 December 2026):**
Shady re-tested live and ranked 15 wrong behaviours (A1–A15) plus a
medium list (B) — all fixed. Big halls draw to 300 seats with the
reason stated when they can't; a short confirmation is refused
(409 `PARTY_SHORTFALL`) unless the guest declares fewer coming, and
the party then shrinks; the dashboard counts people, meals count
per seat; custom questions reach the guest and guest notes reach
the host; the .ics converts the wall time in Africa/Cairo
(DST-aware); check-in refuses unconfirmed guests (409
`NOT_CONFIRMED`); invalid entry codes say "invalid code" and never
enter the offline outbox; a device without a camera gets the reason
instead of "Something went wrong"; deleting a meal warns with
affected counts; Settings blocks past dates, shows a time-change
notice and a visible "Saved"; event names cap at 120 characters;
Duplicate is back and the venue can change after creation (built-ins
+ the event's own venue only); CSV export + Phone column; wa.me
invites dial the guest's number with Arabic texts carrying the
date; the "shown once" sentence is gone; wrong-link messages and a
bilingual 404. B: seating suggestions use groups on round tables,
the import parser (Arabic-Indic digits, "X seats", 0, duplicates,
cap 20), Arabic venue descriptions, delete-guest confirm + undo,
door PIN (optional, default OFF) with the rate limiter moved to the
shared DB (`rate_limit_hits` — exactly 60 then 429, live), mobile
map fixes, swap wording, VIP-per-seat explanation, approved-only
Invited counts. See `REPORT.md` §v2.5. **Finisher corrections:**
the shipped cleanup cutoff (17:36Z) never fired — the twelve live
orphans were created 17:57–18:08Z, and "V25 UI Create" had no rule;
cutoffs moved to 18:15Z. The deploy script never uploaded
`tailwind.config.ts` / `postcss.config.js`, so live builds shipped
with NO Tailwind utilities — `scripts/deploy-upload.sh` now fails
unless both are in the manifest, and the live CSS is byte-identical
to the local build. `npm test` 381/381; `npm run verify:v25`
15/15 (rebuilt UI driver, in the repo now — the previous one was
lost with /tmp). Live-verified by the finisher: 300-seat hall,
party shortfall refusal + shrink, meals per seat, .ics 16:00Z for a
19:00 June Cairo event, unconfirmed check-in refusal, door PIN,
rate-limit 429, CSV export (31/31 fresh probes).

**Live updates** poll every 3 seconds (dashboard + guest map). This is the
local equivalent of Supabase Realtime; see “Production path” below.

**Fonts** are bundled locally via `@fontsource` (Cormorant Garamond, Great
Vibes / Pinyon Script, Montserrat / Jost, Amiri, Cairo) — no Google Fonts
request at runtime, so the pages render identically offline.

## Project layout

```
src/
  app/
    page.tsx                    Host home (event list)
    events/new/                 Venue picker + create event
    events/[id]/                Live dashboard
    events/[id]/guests/         Guest import (review) + guest list + links
    events/[id]/settings/       Edit event: meals (EN+AR), invite text, questions, theme (v1.2)
    invite/[token]/             Guest journey: invitation → map → confirm → QR card
    invite/general/[eventId]/   General-link name-first registration
    checkin/                    Door check-in (camera + typed code + outbox)
    api/                        All routes (zod validation + rate limit + sanitise)
  components/
    SeatMap.tsx                 The hall twin (SVG-positioned tables, seat colours)
    Dashboard.tsx  GuestManager.tsx  InviteFlow.tsx  CheckInPage.tsx
    NewEventForm.tsx  GeneralLinkForm.tsx  SettingsForm.tsx  LanguageProvider.tsx  ui.tsx
    dashboard/                 Dashboard sections (v1.2): links, stats, meals, VIP,
                               suggestions, swap, non-responders, host access, gate
    invite/                    Guest steps (v1.2): invitation, map, confirm, QR card,
                               declined + waiting
  lib/
    db.ts        store adapter: node:sqlite locally, raw pg on Postgres
                 (DATABASE_URL); same .prepare/.exec surface, dialect
                 translation, BEGIN IMMEDIATE → BEGIN transactions,
                 versioned migrations via src/lib/migrations.ts (v2.9)
    demo.ts      demo seed on first boot + demo reset (fixed DEMO_EVENT_ID)
    instrumentation.ts  register(): no database writes (v2.9)
    migrations.ts  versioned migrations + schema_migrations + checksums
                 + advisory lock (v2.9, v2.14.1)
    layout.ts    hall layout: round + cinema shapes + geometry + checkLayout (v1.1/v1.2)
    host-auth.ts host secret: 256-bit random, hash-only storage, verify (v1.2)
    host-client.ts  tab-scoped secret storage + ?host= on host API calls (v1.2)
    booking.ts   hold / confirm / decline / VIP assign / swap / suggestions
                 (+ general-link approval gate, v1.1)
    checkin.ts   idempotent check-in + batch sync
    checkin-queue.ts  device outbox (localStorage)
    events.ts    create event + demo hall layout + stats
    guests.ts    import / approve / remove / remind
    parse-guest-list.ts  deterministic messy-list + Excel parser
    venues.ts    4 demo venues with themes + layouts (v1.2: The Summit Hall, cinema)
    tokens.ts  sanitize.ts  rate-limit.ts  calendar.ts (ICS + Google link)
    i18n.ts    operation-id.ts (client-safe UUIDs)
scripts/
  seed.ts            Demo event: Meridian Labs Annual Dinner, empty hall
  concurrency-test.ts  24 processes, one seat, exactly one winner
  repair-layout.ts   `npm run db:repair` — audit + repair v1 layouts (v1.1)
  verify-screens.ts  `npm run verify:screens` — screenshots + map checks (v1.1/v1.2)
tests/               vitest: booking, check-in, parser, security, layout,
                     repair, cinema layout, host auth, settings, duplicate,
                     calendar, meal repair, postgres (pg-mem),
                     delete event, demo explore, custom venue parser/generator/service/routes + pg-mem,
                     party size, event stats, tombstones,
                     v2.5 booking/calendar/check-in/custom-venue/
                     guests/parser/venue-change + cleanup on pg-mem
                     v2.6 recovery/deputy/door/guest-change/hall-types
                     v2.7 error codes, audit, seating rules, control
                     dial, generator, backup
                     v2.9–v2.11 migrations, rate limiting, host accounts,
                     async data layer; v2.12 frontend splits + VIP flag
                     v2.13–v2.16.2 hardening: event-list privacy,
                     migration lock, cross-event FKs, guest-row lock,
                     atomic event creation, CSV injection (852 passed,
                     4 skipped, 92 files)
public/venues/       Real venue photos (in-app visuals only, no external links)
public/favicon.svg   Gold "M" monogram favicon (v1.1)
```

## Tests

```bash
npm test                # vitest — 852 passed, 4 skipped, 92 files (v2.16.2; booking, check-in, parser, security, layout, repair, cinema, host auth, settings, duplicate, calendar, meal repair, postgres via pg-mem, delete event, demo explore, custom venue parser/generator/service/routes + pg-mem, party size, event stats, tombstones, v2.5 booking/calendar/check-in/custom-venue/guests/parser/venue-change, v2.6 recovery/deputy/door/guest-change/hall-types, v2.7 error codes/audit/seating rules/control dial/generator/backup, v2.9–v2.11 migrations/rate limiting/host accounts/async data layer, v2.12 frontend splits + VIP flag, v2.13–v2.16.2 hardening: event-list privacy, migration lock, cross-event FKs, guest-row lock, atomic event creation, CSV injection)
npm run db:backup     # logical JSON backup of every table (with checksum)
npm run db:restore    # restore a backup into a scratch database (verifies counts + checksum)
npm run load:test      # booking-path load test, built-in fetch only — LOCAL production build only, never the live site
npm run test:concurrency  # 24 parallel processes on one seat → exactly 1 winner
npm run verify:screens  # screenshots + real-browser map checks (production build)
```

## Production path: Postgres via raw pg (live on Vercel since 2 December 2026)

Live at https://seat-invitation.vercel.app (git auto-deploy from
`main`; see `DEPLOYMENT.md`). The swap is implemented (Phase 2,
2 December 2026), rewritten async in v2.10, and verified against
real Neon — create event → import guest → hold → confirm + meal →
QR check-in, second scan shows entry time, demo reset 401 without
credentials (REPORT.md §v2.1; re-verified per round since).

What the production path is:

- `src/lib/db.ts` — env-based store selection (`DATABASE_URL` →
  Postgres via `pg` Pool, max 2 per serverless instance; unset →
  `node:sqlite`); the same `.prepare(sql)` / `.exec(sql)` surface
  for all call sites; dialect translation inside `prepare()`;
  schema comes from versioned migrations (`migrations/`,
  `src/lib/migrations.ts`), never from the request path.
- `src/lib/demo.ts` + `src/instrumentation.ts` — seed on first boot
  (empty events table only), reset to pristine.
- `src/app/api/demo/reset/route.ts` + `vercel.json` — daily cron
  `0 2 * * *`, gated by `CRON_SECRET` (set on the Vercel project,
  production, encrypted) or the demo event's host secret; 401
  otherwise.

Still polling, by decision:

- The 3-second polling stays instead of Supabase Realtime channels
  on the `seats`/`guests` tables.
- Prisma is still NOT used anywhere: its engine download is blocked by
  this environment's egress proxy, and raw `pg` covers the production
  path with no native downloads.

## Deliberately left out of v1

- **Payments** — the organiser collects outside the system; the system only
  books. (Per the product decision.)
- **Rooms** — the engine is generic (bookable unit on a map) but the demo
  only does seats/tables.
- **Licensed music** — the invitation has no audio track in v1; a generated
  Web Audio loop was the agreed direction and can be added without a file
  or a licence.
- **Photo/3D hall** — the twin map is a 2D plan drawn from the real photo.
- **Automatic notifications** — in v1 a moved guest's link updates and the
  host messages them on WhatsApp; automatic push needs guest phone numbers
  in the system.
- **Keep-apart rules** in suggestions — v1 does fill-emptiest-tables +
  keep-families-together; keep-apart and accessibility rules are a later
  step.
- **Host authentication / multi-host accounts** — shipped in v2.11:
  optional hand-rolled DB sessions (scrypt passwords, opaque
  sessions, httpOnly cookie, double-submit CSRF, RBAC). Accounts are
  additive: claiming an event never retires its secret link,
  recovery code or deputy. Per-event secret links remain the
  claim mechanism and the fallback for unclaimed events.

## What could not be verified

- **Real-camera QR scan was not exercised** — only code + the typed-code
  path were tested live. jsQR decoding runs in the browser; the camera loop
  needs a real device to confirm.
- **A real phone on mid-range hardware** — the map and flows were verified
  over HTTP and in the build, not on a physical device.
- **Supabase/Postgres behaviour** — the production path now runs on
  real Neon (Postgres via raw `pg`), verified live end to end
  (REPORT.md §v2.1 and per-round live checks since). No Supabase
  project exists and none is planned; the "researched patterns"
  wording above applied to the pre-live swap only.
