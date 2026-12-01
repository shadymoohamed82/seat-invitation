# REVIEW v1.2 — Full audit of the Seat Invitation System (2026-12-01 night)

Written by Muse after the audit agent stalled: the agent captured ~70 screenshots
(`verify/v1.2-audit/`, every screen EN + AR, 1280px + 390px) but never delivered
its report, so the review below is built directly from those screenshots plus the
known gaps in REPORT.md §5/§6. Every P0/P1 below names the screenshot that proves it.

## What was audited
Host: home, new event (venue picker + form), dashboard, guests/import/review,
invitation links, VIP assign, suggestions, swap, check-in. Guest: invitation,
hall map, hold, confirm + meal, QR entry card, decline + undo, general link
(open/closed), waiting room. Languages EN + AR (RTL). Widths 1280 + 390.

What is GOOD (no action): the hall map is clean on both widths and both languages;
the guest invitation, confirm + meal, QR card and check-in pages are clear and
premium-looking; the import review flow works and flags bad lines; the waiting
room explains itself; the Arabic dashboard flips RTL correctly.

## P0 — must fix before any Fiverr gig (premium-killer / broken flow)

### P0-1. "Private per guest" does nothing — the host cannot find the links
- Proof: `p0-private-before-en-1280.png` and `p0-private-after-click-en-1280.png`
  are byte-identical. Clicking the toggle changes nothing visible.
- The per-guest links actually live on a separate Guests page ("Guests & links"
  button); nothing on the dashboard says that. Shady pressed it and did not know
  what to do — if the maker cannot use it, no host will.
- Fix: the "Private per guest" state must SHOW the links right there (guest name,
  Copy link button, WhatsApp send) or take the host straight to them, with one
  line explaining what to do next. Same for "One general link" (show the link +
  copy + open/close switch inline).

### P0-2. The 3 venue cards do not explain themselves
- Proof: `p0-venue-picker-en-390.png`, `new-event-ar-390.png`,
  `p0-venue-card-1/2/3-STAGE-en-1280.png`.
- The three miniature maps are the SAME layout (10 tables, same dance floor) —
  only the background colour/theme differs. Nothing says choosing a venue changes
  only the look/theme, not the hall shape. On desktop (3 columns) the mini maps
  are tiny and the T-09/T-10 labels are cut off at the edges.
- Fix: bigger readable preview; a plain line under each card saying what it
  changes ("Look only — black & gold theme, 200 seats" / "Look only — garden
  theme, 80 seats"); make the selected card unmistakable. If hall shapes ever
  differ per venue, the maps must actually differ.

### P0-3. No host authentication — anyone with a dashboard URL can see/edit all
- Known gap (REPORT.md §6), not a screenshot finding: there is no login, no
  host account, no per-host isolation on the UI. A buyer must trust who sees and
  changes what. This is the biggest trust gap before real guest data goes on it.
- Fix (needs Shady's decision on scope): host accounts / per-event host secret
  link at minimum; full accounts for a hosted product.

### P0-4. No settings UI — buyer configuration is frozen at creation
- Known from the v1.1 review: meal options, theme, invitation text and RSVP
  questions are set at creation and cannot be changed afterwards without code.
  A buyer asking "change the meals" currently needs a developer.
- Fix: an Edit event / Settings screen for exactly those fields.

## P1 — should fix in the next round

### P1-1. Import review counts an invalid row as a guest
- Proof: `import-review-en-1280.png`. A pasted line "12345" (number only) becomes
  an EMPTY name row with a warning, yet the button says "Save guests (5)" — the
  invalid row is counted. A host will believe 5 guests are saved.
- Fix: exclude invalid rows from the count and from saving (or block save until
  they are fixed/removed), and say so on the button ("Save 4 guests — 1 line
  skipped").

### P1-2. The paste-format instruction is cut off
- Proof: `import-review-en-1280.png` — "One guest per line — a name, an optional
  seat count, an optional group after |." is truncated mid-sentence.
- Fix: let the helper text wrap to two lines; show the full format with one
  example.

### P1-3. Venue names/descriptions are not translated in Arabic mode
- Proof: `new-event-ar-390.png` — page is Arabic but the cards read
  "Metropolitan Ballroom / Black & gold · Chandeliers · Gala" and the capacity
  line mixes English and Arabic ("Cairo · 200 الضيوف"). Built-in venue presets
  should be translated; the i18n dict apparently lacks them.
- Fix: translate venue names, descriptions and capacity lines in the AR dict.
  (Meal names like "Meat"/"Vegetarian" on the Arabic dashboard are host-entered
  event data, not a translation bug — but let the host enter an Arabic name per
  meal option at creation.)

### P1-4. Disabled buttons never say why
- Proof: `guest-confirm-en-390.png` ("Confirm booking" greyed until a meal is
  picked), `general-link-open-en-390.png` ("Continue to your invitation" greyed
  until a name is typed). No hint explains what is missing.
- Fix: a one-line hint under the button ("Pick a meal to continue") or keep the
  button enabled and show the reason on tap.

### P1-5. The guest map links "Back to dashboard"
- Proof: `after-guest-map-390.png` (v1.1 set) — a guest sees "← Back to
  dashboard". Guests have no dashboard; the label leaks host language into the
  guest flow.
- Fix: "Back to invitation" (or remove it — the guest journey has no dashboard).

### P1-6. The waiting room is an empty page
- Proof: `waiting-room-en-390.png` — correct message, but nothing else: no event
  name/date, no live indicator that the page is actually watching for approval.
- Fix: show the event details and a visible "waiting…" state so the guest trusts
  the page is alive.

### P1-7. Home event cards: date wraps and the venue label duplicates
- Proof: `home-en-390.png` — "07:00 PM" drops to its own line; every card
  repeats "The Grand Hall" as a header above the event name.
- Fix: keep date+time on one line (shorter format on mobile); drop the repeated
  venue header or make it a small chip.

## P2 — nice to have / later
- Generated music (approved, not implemented).
- Keep-apart seating rules (deferred).
- Real-camera QR scan and real mid-range phone verification (never done).
- Hosting / domain / HTTPS (local only so far).
- Meal-name Arabic input per event (see P1-3).

## Open decisions for Shady (do not decide for him)
Deployment target/hosting; Fiverr gig pricing; demo event name (keep "Meridian
Labs Annual Dinner"?); scope of host auth (P0-3 — secret link vs accounts);
generated music; keep-apart rules.

## Notes
- The audit harness is `scripts/audit-v1.2.ts` (screenshots in
  `verify/v1.2-audit/`). A one-line TS cast (`(li as HTMLElement).innerText`)
  was applied locally so `npm run build` passes; keep it if that file is ever
  committed.
- Windows build: fixed separately (cross-env, commit a70bd7a0) — `npm run build`
  now works on PowerShell/cmd.
- Tests at time of writing: 51/51 pass; build passes (23 routes).
