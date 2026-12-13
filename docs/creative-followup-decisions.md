# Creative-direction follow-up — decisions with own evidence

> **Historical record — superseded.** This document describes the tree at its stated basis commit, not the current live product: its `/checkin` / `CheckInPage.tsx` surfaces no longer exist — the door is unified at `/door?event=<id>` and `/checkin` only redirects there (Wave 3, head `b638e7ed`). Read it as decision history; `README.md` and `ARCHITECTURE.md` describe current reality.

**Basis:** `CREATIVE-DIRECTION.md` (Creativity Lead, 2026-12-10) + this
worker's own checks in the `c02df608` tree. Every claim below was
re-verified in code and/or in the Step 8 verification screenshots
(`int-step8-verify/screens/v1-dashboard-en-390.png`,
`screens2-light/dashboard-390.png`) — the Lead's word was not taken
as proof. Nothing in a forbidden file was edited
(`src/lib/i18n/*`, `src/components/SeatMap.tsx`,
`src/components/CheckInPage.tsx`, `src/components/DoorView.tsx`,
`src/app/api/**`, `src/app/globals.css`, `package.json`): items that
need those files are decided + specified here for their owning worker.

## D-C2 — One label for one action: AGREE, not implemented here

**Verified real.** `src/lib/i18n/en.ts:174` `scanCamera: "Scan with
camera"` (used `CheckInPage.tsx:634`) vs `en.ts:292` `doorScanQr:
"Scan QR"` (used `DoorView.tsx:1068`). AR matches the split:
`ar.ts:154` `scanCamera: "امسح بالكاميرا"` vs `ar.ts:269`
`doorScanQr: "امسح الرمز"`. Same action, two labels — the Lead is
right, and "Scan with camera" is the better label (it says what the
button does; "QR" is jargon for a first-time door temp).
**Fix spec (dict + door owner):** `DoorView.tsx:1068` uses
`dict.scanCamera`; delete `doorScanQr` from `en.ts` AND `ar.ts`
(both, or the language-purity key-parity test breaks). Check
`tests/language-purity.test.ts` for key references before deleting.
**Status:** decided, awaiting the owning worker. Cost: trivial.

## D-C4 — Map chrome must use the card's ink; twin must fit: AGREE, not implemented here

**Verified real, both parts, in the Lead's own screenshot
(`v1-dashboard-en-390.png`) and in code.**
- (a) Ink: the Grand Hall theme is LIGHT (`src/lib/venues.ts:43-45`:
  bg `#FAF6EF`, ink `#3B2A1E` dark brown) but the dashboard map
  lives in `.card-live` (`src/components/dashboard/HallMapSection.tsx:79`;
  `src/app/globals.css:396-402`: background `#171310`, color
  `#faf6ef` — dark). The 3D pill uses `theme.ink`
  (`SeatMap.tsx:979`, also `:992`, `:1002`) and the legend uses
  `style={{ color: theme.ink }}` (`SeatMap.tsx:1767`). Dark brown
  on near-black: in the screenshot the "See the hall in 3D" pill is
  barely legible and the legend ("Available / Booked / VIP reserved")
  is washed out by the map's bottom gradient ("ENTRANCE" barely
  legible). Mechanism confirmed exactly as the Lead described.
- (b) Clipping: in the same screenshot the outer seat rings are cut
  at the frame edges — left column of T-03/T-04/T-05 seats and right
  column of T-06/T-07/T-08 seats render as half-dots sliced by the
  frame. (The older `screens2-light/dashboard-390.png` shows the
  same clipping on the light card, so it is not a dark-card-only
  artefact.) Clipping agent: `SeatMap.tsx:1068` — the map frame is
  `overflow-hidden`; the seat dots extend past the layout's extreme
  coordinates, so the frame slices them. S-24 proves seat *centres*,
  not framing — the Lead's distinction is correct.
**Fix spec (SeatMap owner, theme/token layer — never one page):**
SeatMap needs a "surface ink" distinct from the venue theme ink:
the caller passes the ink of the surface the map sits on
(`#faf6ef` on `.card-live`, `theme.ink` elsewhere) and the pill +
legend + any other chrome render in it, while the map itself keeps
the venue theme. For framing: inset the layout-to-pixel mapping by
one seat-dot radius + margin so every seat's full dot fits inside
the frame, and add a regression test asserting all seat *edges*
(min/max x/y including dot radius) stay inside the frame at 390px
in both light and dark venues. Do NOT fix by removing
`overflow-hidden` (it owns the rounded corners).
**Status:** decided, awaiting the owning worker. Cost: small–medium.

## D-C1 — /checkin order hero → camera → typed code → result → Still Outside → picker: AGREE, not implemented here

**Verified real.** Current `/checkin` render order in
`CheckInPage.tsx` (return from `:474`): scoped-event box (`:496`),
no-phone link (`:511`/`:522`), **Still Outside section (`:532`)**,
camera + typed code (`:604`), picker when unscoped (`:728`),
**result block last (`:814`, `{result && …}`)**. `/door` already
orders QR mode scan → typed code → notice → result → search →
detail → list (`DoorView.tsx`, composition comment + blocks). The
two door surfaces disagree, exactly as the Lead says; the Step 8
note's "camera above the picker" claim is true but incomplete —
Still Outside sits above the camera. Door-night evidence agrees:
a queue, one phone, dim light — every scroll is queue time, and
the scan result is the thing the door person waits for
(pretixSCAN's rule: result as a first-class screen, never a toast
at the bottom).
**Decision on scope:** do the FULL reorder, not a split. The
button order (camera before Still Outside) and the result-card move
are the same JSX reorder of already-guarded blocks — pinning one
without the other leaves the result at the bottom, which is the
worse half of the problem. Recommended order (scoped): hero →
scoped-event box → no-phone link → camera → typed code → result →
Still Outside → (picker stays last, unscoped only — it gates
everything above it, so it cannot move up). Pure reorder, no logic
change; the guards (`scopedEventId`, `unlocked`, `finished`) stay
where they are.
**Status:** decided, awaiting the owning worker (`CheckInPage.tsx`
is forbidden to this worker). Cost: small.

## R13a — Signed-in devices show raw user-agents: FIXED (this worker)

**Verified real** in `v1-dashboard-en-390.png`: "Mozilla/5.0 (X11;
Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko)
HeadlessChrome/131.0.0.0 Safari/537.36 · This device" + the
already-present "Last seen Wednesday, December 9, 2026 · 08:04 PM"
line. Mechanism: `src/app/api/auth/login/route.ts:49` and
`register/route.ts:31` store the raw `user-agent` header (sliced to
120 chars) as `deviceLabel`; `AccountPanel.tsx:526` rendered it
verbatim.
**Fix (shipped here):** display-time parsing, no API change —
`src/lib/device-label.ts` (new, dependency-free:
`formatDeviceLabel()` → "Chrome on Linux", "Safari on iOS",
"Firefox on Windows", "Edge on Windows", "Opera on Windows",
"Chrome on Android", "Chrome on iOS"; unparseable labels such as
"door" pass through; unknown UAs truncate to 80 chars; null/blank
→ `""` so the caller falls back to the session id).
`AccountPanel.tsx` renders `formatDeviceLabel(s.deviceLabel) ||
s.id.slice(0, 8)` and the stale "default label is the user-agent
string" comment was corrected. Parsing at display time (not at
login) means every stored session — including pre-fix ones —
renders friendly. Tests: `tests/device-label.test.ts` (12 cases
including the exact screenshot UA).
**Status:** FIXED + tested. No dict change, no API change, no new
dependency.

## R13b — "WAITING FOR A REPLY" breaks mid-phrase: VERIFIED REAL, correct fix is a dict change (not done here)

**Verified real** in both screenshots: the pending stat card reads
"WAITING FOR A / REPLY" (two lines, broken mid-phrase). Measured:
`.eyebrow` is 11px with `0.28em` tracking
(`src/app/globals.css:174-180`); "WAITING FOR A REPLY" is 20
letterspaced caps ≈ 194px, but the 2-column grid
(`StatsSection.tsx:223`, `grid-cols-2`) leaves ≈ 141px of content
width per card at 390px. It cannot fit on one line — the wrap is
structural, not a fluke. The label is `dict.pending`
(`en.ts:76`: "Waiting for a reply", `StatsSection.tsx:227`).
**Why no component-side fix was shipped:** a component-only fix
cannot work cleanly — `whitespace-nowrap` at any tracking that
preserves the eyebrow treatment still overflows ≈ 141px
(10px/0.08em ≈ 136px only by crushing the treatment), and
`text-balance` still breaks mid-phrase. The correct fix is a
shorter label ("Awaiting reply", 14 chars ≈ 135px at eyebrow
metrics — fits). That is a dictionary change, and `src/lib/i18n/*`
is forbidden to this worker.
**Fix spec (dict owner):** shorten `pending` in `en.ts` AND `ar.ts`
to a label that fits one line at 390px in the 2-column grid
("Awaiting reply" / AR equivalent of matching length), and add a
regression assertion on the rendered label width or a snapshot of
the stat grid at 390px. Do not "fix" it with nowrap — it would
clip or overflow.
**Status:** verified, awaiting the dict owner.

## R13c — Door progress headline strands "11%": AGREE, not implemented here

**Verified real in code.** The headline is
`doorProgress: "Arrived {arrived} / Expected {expected} — {pct}%"`
(`en.ts:290`; AR `ar.ts:267`: "وصل {arrived} من {expected} —
{pct}٪") rendered as one `font-serif text-3xl` paragraph in the
dark progress card (`DoorView.tsx:1775-1781`, card at `:1774`).
At 390px the `text-3xl` serif string is wider than the card, so
the percentage wraps onto its own line — the Lead's
`v6-door-success-390.png` reading is consistent with the markup
(one unbroken paragraph, no `whitespace-nowrap` opportunity at
that size; the `{pct}%` has no non-breaking tie to its number).
**Fix spec (DoorView owner):** keep one line where it fits and
fall back gracefully where it does not — e.g. render the
percentage as its own styled unit (`Arrived 1 / Expected 9` on
one line, `11%` large beside/below it as the headline number)
or drop the headline to `text-2xl` with `whitespace-nowrap` on
the `{pct}%` segment. Either way the percentage must never dangle
alone; verify at 390px EN + AR (AR is shorter and may already fit
— check before changing the AR rendering).
**Status:** decided, awaiting the owning worker. Cost: trivial.

## D-C3 — "No seat yet" must never appear on a seatless event: AGREE, not implemented here

**Verified real, all four sites.** The same key
(`stillOutsideNoTable`, `en.ts:1207` "No seat yet" /
`ar.ts:1125` "لسه مالوش مقعد") renders in four places, confirmed
in code: `CheckInPage.tsx:569` (still-outside list row),
`DoorView.tsx:1049` (`tableSeat()` helper — search result +
guest list), `DoorView.tsx:1206` (queued-guest detail),
`DoorView.tsx:1271` (result card when `!result.seatLabel`).
The key conflates two facts — "hasn't picked yet" (seated event)
and "this event has no seats" (seatless event) — and the AR copy
carries the same wrong implication ("still doesn't have a seat
[yet]").
**Cross-check against the modularity rule:** Phase 3 is explicit —
behaviour by DATA, never a type flag (`venue_id IS NULL` = no
hall). The seat line must follow it: no seating → no seat line at
all (no dash, no explanation), as the Lead recommends. On a seated
event "No seat yet" stays correct.
**Feasibility note for the owning worker (found in this check):**
neither `DoorView` nor `CheckInPage` currently knows whether the
event has seating — a grep for `venueId|seatingOff|hasSeating|
venue_id` in both files returns NOTHING. The fix therefore needs
small plumbing, not just a condition: thread a `hasSeating`
boolean into `DoorView` (prop from the door page — the event row
is already loaded there) and into `CheckInPage` (extend the
still-outside payload or the scoped-event load), then gate all
four render sites on it. The four sites are the complete list —
no other `stillOutsideNoTable` uses exist outside the dicts.
**Status:** decided, awaiting the owning worker (both files
forbidden to this worker). Cost: small (condition + plumbing).
