# REVIEW v1.4 — Full-system audit of the Seat Invitation System

**Audited version:** v1.3.1 — commit `669faa58` (106/106 tests, 30 routes).
**Audit date:** 2026-12-02.
**Method:** isolated snapshot of the v1.3.1 code at `/tmp/seat-audit-v131/` (live dir untouched — the v1.4 build agent was editing it concurrently), production build on http://localhost:3210 with scratch DB `/tmp/scratch-v131.db`, demo event Meridian Labs Annual Dinner (`b72accca-…`). `npm test` 106/106 and `npm run build` (30 routes) re-run by the auditor. Visual harness (`npm run verify:screens -- --guest`) light + dark: **PASS**, 68 screenshots. Extended audit script (`scripts/audit-v1.4.ts`, in the snapshot): 31 flow checks; every failure re-triaged by hand with focused re-check scripts (`recheck-v1.4.ts`, `recheck2-v1.4.ts`, `recheck3-v1.4.ts`, `probe-create.ts`, `probe-toggle-scope.ts`). ~30 screenshots read personally. Full check list in the appendix; check JSONs in `verify/v1.4-audit/` (`audit-v1.4-checks.json`, `recheck-v1.4-checks.json`, `recheck2-v1.4-checks.json`, `recheck3-v1.4-checks.json`).

**Note on timing:** the v1.4 build landed on GitHub (`5d3e22d`, 124/124 tests) *during* this audit. This review is of v1.3.1 as audited. Where a finding was checked against the live v1.4 code, it says so. §5 maps every finding to v1.4 coverage.

**Verdict:** the system is genuinely solid — the engine, the flows, and the Arabic are all real (see §4). But there are **2 P0s**, and the worst one sits on the single most-opened page in the product: **a guest cannot tap the language toggle on the invitation**. The second P0 makes the cinema dashboard unreadable in the default mode. Neither is in v1.4. Fix those two before anything else.

---

## P0 — broken / wrong

### P0-1. The language toggle cannot be tapped on the guest invitation — EN+AR, 1280 and 390

**What happens.** On the guest invitation (step 1 — the page every guest opens), the `EN | عربي` toggle is visible but dead. Tapping it does nothing. Playwright clicks time out after 30 s at both widths. `document.elementFromPoint` at the toggle's centre returns the invitation's own hero section, not the button.

**Measured (390 px, invitation step):** toggle box x=287 y=25 w=87 h=26; hero section top y=36 — the section's top edge sits *inside* the toggle's box. On the hall-map and confirm steps the same section starts at y=68 and the toggle is topmost and works; on the dashboard it works too. So the bug is invitation-only.

**Root cause.** `src/components/invite/InviteScreen.tsx:44` — the monogram seal has `-mt-8` (negative top margin, −32 px). It collapses with the section's `mt-4`, pulling the whole `<section class="rise mt-4 text-center">` up over the header. The section paints after the header in DOM order, so it intercepts the tap. `-mt-8` exists nowhere else in the invite components — only InviteScreen.

**Impact.** For a bilingual product this is the worst possible place: an Arabic guest who opens an English-first invitation cannot switch to Arabic, and vice versa. The language-purity work in v1.3.1 is invisible to a guest who cannot reach the toggle. Every other screen's toggle works, which is why the harness (which switches language via cookie, never by tapping) never caught it.

**Fix.** Remove the overlap, don't move the toggle: drop the `-mt-8` (or give the header `position: relative; z-index: 10`), and add a test that actually *clicks* the toggle on the invitation at 390 px and asserts `dir` flips. **Survives into v1.4** — live `InviteScreen.tsx:44` still has `-mt-8`; v1.4 did not touch it.

**Evidence:** `verify/v1.4-audit/r2-toggle-390.png`, `recheck3-v1.4-checks.json` (R4), `probe-toggle-scope.ts` measurements, `audit-v1.4-checks.json` ("language toggle" FAIL, reproduced twice).

### P0-2. The cinema (Summit Hall) dashboard is unreadable in light mode — the default mode

**What happens.** Open the Tech Summit 2027 dashboard (cinema shape, Summit Hall theme) in light mode: the stat numbers (1 / 0 / 0 / 1), the Attendance % , the meal chips, the section body text and the host-access text render in ivory (`#F2EBD8`) on light-grey cards — contrast ≈ 1.4:1, effectively invisible. The section headings stay dark and readable, so the page looks half-printed: headings fine, numbers and body gone. In dark mode the same page is fully readable (dark cards, ivory text).

**Root cause.** Summit Hall's theme is dark (`bg #12151F`, `surface #1A1E2A`, `ink #F2EBD8`), and the venue theme applies in light mode too (venue identity). But the dashboard cards use a fixed `bg-white/60–70` (`src/components/dashboard/StatsSection.tsx:28,57`) — designed for the ivory halls. White-at-70% over a near-black background renders light grey, while the text uses the theme's ivory ink. The 26 dark-contrast tests from v1.3 only cover the `toDarkTheme()` derived palettes, never the venue's native light-mode rendering — that's how it slipped through.

**Impact.** The second hall shape — the headline v1.2 feature, the proof the engine is general — is unreadable in the mode every host opens first. A conference host sees a dashboard whose numbers they cannot read.

**Fix.** Cards must use the venue theme's `surface` (or derive the card background from the theme) instead of fixed white; add a contrast test that renders *each venue's native theme in light mode* and asserts ink-on-surface ≥ 4.5:1. **Not in v1.4 scope** — survives.

**Evidence:** `verify/v1.4-audit/dashboard-cinema-1280.png` (light, unreadable) vs `dashboard-cinema-1280-dark.png` (dark, fine); `verify/v1.4-audit/guest-cinema-map-390.png` (guest side is fine — the bug is the dashboard cards, not the map).

---

## P1 — confusing / missing

### P1-1. The new-event form is pre-filled with the demo event's data

`src/components/NewEventForm.tsx:39-40`: `useState("Meridian Labs Annual Dinner")`, `useState("2027-03-12T19:00")`, meals Meat/Vegetarian pre-filled. A host who clicks **Create event** without editing creates a second "Meridian Labs Annual Dinner" on the demo date. This is demo data shipped as defaults in a product about to be sold. **Fix:** empty name + empty date with placeholders (v1.4's Duplicate review screen already does this correctly — empty name, highlighted empty date — the plain create form should match it). **Survives into v1.4** — live `NewEventForm.tsx:39-40` unchanged. Evidence: `new-event-1280.png`, `r-create-3-theme.png`.

### P1-2. Misleading empty states when there are zero guests

With 0 guests the dashboard says **"Everyone has a seat."** (VIP section) and **"Everyone has replied — nothing to chase."** (Still waiting). A host reads both as "done" when nothing has started. Fix: "No guests yet — add guests first" / "No guests yet — import your list to see who hasn't replied." Evidence: `dashboard-1280.png`.

### P1-3. Two identical theme toggles on the general-link page

`general-link-1280.png` shows two monitor icons side by side in the header, then `EN | عربي`. Guest-facing page; two toggles, no visible difference, unclear which does what. (The guest invitation has one; the dashboard has one.) Fix: render one. Evidence: `general-link-1280.png`.

### P1-4. The home headline contradicts the decided positioning

Home says **"Every guest. Every seat. One live map."** The positioning Shady approved on 2026-12-02 is **"The invitation that seats itself."** / "Every guest picks their seat in seconds. The host watches the hall fill live. One event, one price." The first thing a buyer reads is not the decided message. Fix: use the decided line. Evidence: `home-1280.png`, `x-home-multi-1280.png`.

### P1-5. "Still waiting" silently shows only the first 20 non-responders

`src/components/dashboard/NonResponders.tsx` — `nonResponders.slice(0, 20)`, no "and N more". At ICP scale (100–300 guests, 50 non-responders) the host sees 20 names under a header that says (50), with no explanation. Fix: "Showing 20 of 50" + show-all / pagination. Evidence: code + `x-suggestions-1280.png` (4 shown of 4 — the truncation is invisible at small scale, which is why it was never noticed).

### P1-6. "THE REAL PLACE" eyebrow on the guest map, with no photo

`guest-map-390.png`, `guest-cinema-map-390.png`: the map screen's eyebrow says THE REAL PLACE, but no venue photo is shown (organizer-provided, none given). Leftover from the photo+map screen; it promises a real place and shows a drawing. Under Shady's bar ("everything must have a purpose") this eyebrow currently has none. Fix: drop it, or show the venue photo thumbnail here when one exists. Evidence: `guest-map-390.png`.

### P1-7. Home cards cannot distinguish same-named events

`x-home-multi-1280.png`: two "Tech Summit 2027" cards, identical name/date/venue, no guest counts, no status. A host with two events of the same name cannot tell them apart from home. v1.4 adds Upcoming/Finished badges (partial fix); counts would finish it. Evidence: `x-home-multi-1280.png`.

---

## P2 — polish

- **P2-1.** Dashboard eyebrow reads **"LIVE DASHBOARD · LIVE"** — "LIVE" twice. Evidence: `dashboard-1280.png`.
- **P2-2.** A **"Back to dashboard"** link sits at the bottom of the dashboard itself (self-link, no purpose). Evidence: `dashboard-1280.png`, `x-suggestions-1280.png`.
- **P2-3.** Meal EN/AR inputs have no visible labels — two side-by-side boxes, nothing says which is English and which is Arabic (new-event form and Settings). Evidence: `new-event-1280.png`, `settings-1280.png`.
- **P2-4.** The VIP select's `<label>` is not programmatically associated with the `<select>` (no `htmlFor`/`id` in `VipAssign.tsx`) — screen readers cannot tell what the dropdown is. Minor a11y. Evidence: code; the extended audit's `getByLabel` could not find it (the select itself works — verified by re-check R3).

---

## §4 — What works (verified in this audit, not just claimed)

- **Hall maps, both shapes, all modes:** no overlaps, no overflow, no console errors — harness light + dark PASS; cinema geometry check: 8 rows, 0 overlaps at 1280. Guest cinema map → entry card "Row A · Seat 1" end to end.
- **Booking engine:** 106/106 tests green (re-run); concurrency 24 attempts → 1 winner is covered by the suite. Hold → confirm + meal → QR card → ICS works; seat cap, second-guest-refused, direct-confirm-without-hold rejected (suite).
- **Host gate:** shown without secret in EN and AR; wrong secret says so plainly; create-link flow exists for secret-less events (conditional button, verified in code — the demo event has a secret, so the button correctly does not show).
- **General link + approval:** register → waiting room (event, date, venue, live line) → host approve via API → guest sees the invitation. Decline → "We'll miss you" → undo returns to the invitation.
- **Check-in:** valid code shows name + table + entry time; second scan reports already-entered with the original time; wrong code shows a clear error and is *not* queued; offline scan queues, syncs on reconnect, re-scan shows already-entered. All verified live.
- **Settings:** save round-trips — renaming "Meat" → "Beef Fillet" is reflected on the dashboard. Import review flags bad rows with reasons and excludes them from the save count.
- **Suggestions:** "Get suggestions" produces real output (Second Guest → T-09 · 1,2 etc.) with Apply buttons.
- **Remind:** opens WhatsApp with a ready message; the section says plainly nothing is sent automatically. (Verified as a link in the AR dashboard screenshot; behaviour verified in v1.2.)
- **Arabic:** dashboard, guests, check-in, general link and invite map load in AR without console errors; RTL correct; copy pure Arabic except allowed exceptions (verified by reading `dashboard-ar-390.png`: meal chips "لحوم: 1", date fully Arabic).
- **VIP (v1.3.1 one-tap):** host picks an unseated guest, taps a seat, the booking lands in the DB (verified: seat BOOKED). Two-tap is v1.4's change.

---

## §5 — What v1.4 (commit `5d3e22d`, landed during this audit) already covers vs what remains

| v1.4 item | Status in v1.4 | This audit's note |
|---|---|---|
| Duplicate event (Variant 1) | Done — 124/124 tests | Did not exist in v1.3.1 (verified: home/dashboard contain no Duplicate affordance) |
| Calendar in the guest's language (.ics + Google) | Done | **Confirmed broken in v1.3.1:** `.ics` fetched with `lang=ar` is entirely English (`SUMMARY:Meridian Labs Annual Dinner`, English description). Re-check R5. |
| Two-tap VIP assign | Done | One-tap verified working in v1.3.1 (R3); two-tap is the v1.4 change |
| Old-meal Arabic repair at read time | Done | English-only meals fell back to English in AR in v1.3.1 (known open item) |
| Invitation-text helper duplicating its placeholder | Done | Confirmed present in v1.3.1 (`new-event-1280.png`, `settings-1280.png`) |
| `/api/checkin` host-gating | Investigated, deliberately NOT done; safe alternative shipped: event-scoped door page (`/checkin?event=<id>`), other events' codes rejected | Agree with the call — gating with a secret would break the offline outbox and the door flow. Entry code is the credential (unguessable, unique, rate-limited). |
| **P0-1 language toggle (invitation)** | **Not covered — survives** | Live `InviteScreen.tsx:44` still `-mt-8` |
| **P0-2 cinema dashboard contrast (light)** | **Not covered — survives** | |
| **P1-1 demo-prefilled create form** | **Not covered — survives** | Live `NewEventForm.tsx:39-40` unchanged |
| P1-2 misleading empty states | Not covered | |
| P1-3 duplicated toggle (general link) | Not covered | |
| P1-4 home headline vs decided positioning | Not covered | |
| P1-5 Still-waiting truncation at 20 | Not covered | |
| P1-6 "THE REAL PLACE" eyebrow | Not covered | |
| P1-7 home cards indistinguishable | Partially covered (Upcoming/Finished badges) | Counts still missing |
| P2-1…P2-4 | Not covered | |

**Deployment (from DEPLOY.md + the deploy agent's Phase 1):** Vercel project `seat-invitation` exists, zero deployments, not git-linked. Phase 2 is now unblocked on v1.4 (it has landed) but still blocked on the database: Shady's 2-minute Neon install click in the Vercel dashboard Marketplace (free, no card), or his choice of Supabase. **Deployment protection (SSO) is ON by default — Phase 2 must disable it or the public demo URL hits a login wall.**

---

## §6 — Still unverified anywhere (not new, restated so it is not lost)

- Real-camera QR scan on a physical device at a real door (code-only so far; typed code is the proven fallback).
- Performance on a real mid-range phone (headless Chromium at mobile viewport only).
- Postgres behaviour (all testing is SQLite; the Phase 2 swap is untested).
- The hosted live demo URL (does not exist yet — the biggest sellability gap, unchanged).

---

## Appendix — full check results

**Extended audit (31 checks, `audit-v1.4-checks.json`): 25 pass, 6 fail — re-triaged:**

| Check | Result | Triage |
|---|---|---|
| Demo event resolvable | PASS | |
| Picker step 2 appears @1280 / @390 | PASS | |
| Picker back-to-shape @1280 / @390 | PASS | |
| UI create event | FAIL → **script artifact** | Selector `input[type="text"]` matches nothing — inputs carry no `type` attribute (property defaults to "text"). Re-verified PASS with `getByRole("textbox")` (recheck3 R1). |
| Host gate shown without secret (en / ar) | PASS | |
| General-link register returns guest | PASS (201) | |
| Waiting room shown for unapproved guest | PASS | |
| Host approve via API | PASS (200) | |
| Approved guest sees invitation | PASS | |
| Declined screen offers undo | PASS | |
| Undo decline returns to invitation | PASS | |
| Check-in test guest booked via UI | PASS (ML-ECG9-ZF) | |
| Check-in valid code shows guest + table | PASS | |
| Second scan reports already-entered | PASS | |
| Wrong code shows a clear error, not queued | PASS | |
| Offline scan is queued | PASS | |
| Offline scan synced; re-scan already-entered | PASS | |
| Settings save confirms | PASS | |
| Dashboard reflects renamed meal | PASS | |
| Import review | FAIL → **script artifact** | Button is "Review list", not "Parse". Re-verified PASS (recheck R2: skipped rows + save count shown). |
| AR spot-check pages load without console errors | PASS | |
| Cinema map @1280, no overlapping rows | PASS (8 rows, 0 overlaps) | |
| ICS language | FAIL → **REAL, fixed in v1.4** | `.ics` with `lang=ar` is all-English (recheck R5). |
| VIP assign | FAIL → **script artifact** | `getByLabel` fails — label has no `htmlFor` (P2-4). Select works; one-tap assign lands a BOOKED row in the DB (recheck3 R3). |
| Suggestions produce output | PASS | |
| Remind button | FAIL → **script artifact** | Remind is an `<a>` (wa.me link), not a `<button>` — the check looked for a button. Exists and is correct (AR dashboard screenshot). |
| Duplicate does NOT exist yet in v1.3.1 | PASS (home:0 dashboard:0) | Covered by v1.4. |
| Language toggle | FAIL → **REAL, P0-1** | Reproduced at 1280 + 390, invitation step only; measured overlap; survives into v1.4. |

**Re-checks:** recheck (4/8 — 3 script bugs + 1 real ICS + 1 real toggle + 1 server restart), recheck2 (3/7 — same, plus the `input[type="text"]` diagnosis), recheck3 (4/5 — R1 create PASS, R3 VIP PASS, R4 toggle @1280 invitation FAIL, R4 toggle @1280 dashboard PASS). Probe `probe-create.ts` proved the selector issue (`inputs=8 textInputs=0`, JS alive). Probe `probe-toggle-scope.ts` measured the overlap per guest step (invitation: section top y=36 over toggle y=25–51; map/confirm: section top y=68, toggle topmost).

**Counts:** P0 = 2, P1 = 7, P2 = 4. Worst 5: (1) language toggle dead on the invitation; (2) cinema dashboard unreadable in light mode; (3) create form pre-filled with demo data; (4) "Everyone has a seat / replied" with 0 guests; (5) duplicated theme toggle on the general-link page.

**Screenshots:** `~/workspace/seat-invitation/verify/v1.4-audit/` — 68 harness shots (light + dark, EN + AR, 1280 + 390, both shapes) + 21 extended-audit shots (`x-*.png`) + re-check shots (`r-*.png`, `r2-*.png`, `r3-*.png`) + check JSONs. Audit scripts (snapshot only, not part of the product): `/tmp/seat-audit-v131/scripts/audit-v1.4.ts`, `recheck-v1.4.ts`, `recheck2-v1.4.ts`, `recheck3-v1.4.ts`, `probe-create.ts`, `probe-toggle-scope.ts`.

**Companion deliverable:** per-customer playbook — `~/workspace/research_notes/seat-invitation-per-customer-playbook-20261202/playbook.md` (408 lines): all 6 segments, plus §8 the corporate annual dinner circle (HR organizer, finance approver, employees/guests, door team, venue contact, agency, CEO/sponsor, catering), §9 the circle test checklist, §10 who we do NOT help yet, and 22 handling rules in §7.
