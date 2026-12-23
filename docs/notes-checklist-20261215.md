# Shady notes checklist — every prior note, closed or named open

Date: 2026-12-15, refreshed 2026-12-16 (check11 slice B), base
line refreshed 2026-12-17 (agentic8 slice C).
Base head: `36d19ca`, CI #319 green (given in brief; this tree is
not a git repo, so the head/CI pair is recorded as brief-given).
Migrations `000`–`045`. Rows below keep their dated evidence;
rounds since (separate halls, persona home, agentic rounds) are
recorded in `CHANGELOG.md` and `docs/leftovers-audit.md`.
Previous refresh base was `2c5c9a6` (CI #255); rounds since —
clarity, CSP, hardening 1–2, R2, team lifecycle/UI, trust pages,
stranger rehearsal, worlds purity, template finder/search, guided
demo, teddy AI, 3D aisles — are closed below with tree evidence.
Nothing pushed by this slice; CLOSED below means evidence in this
tree or MEMORY.md's live record as stated, provisional until the
coordinator merges + final-head CI + live check.

## Sources and method

Every item below comes from one of three records, checked against this
tree (file/route/test presence) on 2026-12-15:

1. `~/AGENTS.md` standing orders (binding every round).
2. `~/MEMORY.md` (curated decisions, open actions, round verdicts).
3. `AUDIT-2251.md` — the line-by-line audit of Shady's 2026-12-14 22:51
   market-readiness message (108 rows, §0–§9). Rows below cite audit
   numbers; where the audit said GAP/IN-ROUND and the tree now carries
   the work, the status is updated with the new evidence. Where the
   audit said LIVE and nothing contradicts it, it stays CLOSED with the
   audit's evidence class (file/route/test in tree).

Status codes:

- **CLOSED** — done, with evidence in this tree (or recorded live in
  MEMORY.md with head/CI; that provenance is stated, not re-proven here).
- **OPEN — named** — not done; owner + reason + when are stated. Nothing
  is silently dropped: an item with no owner would be a defect of this
  checklist itself.
- **SHADY** — only Shady can close it (decision, console, phone pass).
- **PROCESS** — a standing rule, closed by being carried in every brief
  and judged at acceptance; it is never "finished" once.

Honest limits: this checklist did not fetch the live site, GitHub, or CI.
"Live" claims are MEMORY.md's record: market-gaps2 `b40fb3e` (CI #237),
ceremony `2770c90`, ceremony2/focus `6d77f7d` (CI #239),
lifecycle+editor `168db9a`, beauty `4a9334d` (CI #241 bundle red at
that head), identity+Christmas+engineering `df32cab` (CI #249),
design-depth `e54fbc1` (CI #251), 3D/AI/permissions + identity
unification `6531c2a` (CI #253), big-checklist/next to base
`2c5c9a6` (CI #255, brief-given), clarity/product-ready to check8 +
first hardening merge `5ffa17e` (CI #286 + CodeQL #81, MEMORY
2026-12-16), hardening-2, then check9/check10 rounds to base
`1d1f307` (CI #301 green, brief-given). Tree evidence proves the
code exists at this base. The coordinator's merge + final-head CI +
live check proves it shipped. Migrations then 000–043; 108 API
route files; 402 Vitest test files (counted in tree, check11
slice B; its own new test file makes 403 in the packaged tree).

---

## A. Constants — gates, never scored (AGENTS.md + MEMORY.md)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| A1 | Data security first | PROCESS | Gate in harness-evals; per-account isolation, IDOR denials, operator audit (audit §6.3/§6.4/§9.9) |
| A2 | No automatic sending, ever | PROCESS | Send queue is remind-only, host sends manually (audit §5.6); no auto-send path in tree |
| A3 | No faking Vision | PROCESS | Vision count with timeout + assumption chips; `docs/twin-vision-proof.md` claims synthetic proof only, real-photo accuracy explicitly unclaimed |
| A4 | Never touch CRON_SECRET | PROCESS | Untouched by every slice incl. this one |
| A5 | No test data on live | PROCESS | Demo is badged sample data, excluded from operator counts; scratch DBs only for verification; guided try-it banner guest→door→own event (`tests/demo-guided-try.test.ts`) |
| A6 | Language purity EN/AR (exceptions: toggle, WhatsApp, entry codes, URLs, numbers/dates, host-typed data) | CLOSED | `tests/language-purity.test.ts` green in this slice's targeted run |
| A7 | Guest/door never see price, lock, or registration | CLOSED | Audit §4.10/§9.9; public doors carry no price/lock copy |
| A8 | No paid services; free tiers / self-built / DB-based only | PROCESS | Sentry/uptime hooks OFF pending Shady's free accounts (`docs/observability-setup.md`); running cost zero recorded 2026-12-14 |
| A9 | Big architecture changes need written proposal + Shady approval | PROCESS | Standing order; none made silently in recorded rounds |
| A10 | Per-account isolation; Shady operator cross-client view the sole exception, own design | CLOSED | Audit §6.4/§9.9; operator overview is aggregate-only with seeded-secrets-absent test |
| A11 | Flags OFF until operating requirements complete + verified | CLOSED (held) | `ACCESS_LOCK_MODE`, `AUTH_BETTER_ENABLED`, link-lifetime default off; `ORGANIZER_ACCOUNT_AUTHORITY` + `TEAM_WORKSPACES` activated default-on after their operating requirements verified (explicit-off rollback) in `src/lib/shared/*-mode.ts`; `docs/flag-on-readiness.md`, `docs/flag-on-final-checklist.md` |
| A12 | Study competitors/references, never copy (Mithaq, Dribbble, Waheed) | PROCESS | Design-system header records study-never-copy; seal is own divider-diamond identity, brand monogram seal stays removed |

## B. Working method — how Shady wants the team to run

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| B1 | Done = pushed + final-head CI-green + live-verified; never local-only | PROCESS | This slice is explicitly NO-push; it reports as provisional until coordinator merges + CI + live |
| B2 | Finished+verified pushes immediately (standing authorization); batch on his return; notify the moment work finishes, even late | PROCESS | Coordinator-owned; approval cards only while he is present |
| B3 | Verify before claiming; report what changed AND what will NOT be done; green CI run number is proof | PROCESS | Every BUILD-REPORT carries a NOT-done list; this one does |
| B4 | No randomness: plan, named owners, checks before code, evidence before claims, leftovers owned/scheduled or deferred with reason | PROCESS | This checklist is that leftover ledger; slice C test was written and seen failing (11/13) before code |
| B5 | One owner per slice, no file collisions, rows sequential | PROCESS | Slice C touched core surfaces only; invite/ceremony files left to slice A |
| B6 | Equip every engineer explicitly (skills/books/resources by path) | PROCESS | Brief carried frontend-ux/frontend-design/ui-ux/persona-true-defaults/web_build_verification/harness-evals + Waheed notes |
| B7 | Search GitHub/Python for proven patterns before building; study never copy; check licences; honest accounting of shared resources | PROCESS | Slice C needed no library: CSS + existing IntersectionObserver Reveal; adding a motion dependency was rejected as bundle cost with no gain |
| B8 | Clean everything: independent feature modules, small functions/files, no duplication | PROCESS | `tests/feature-boundaries.test.ts` (audit §6.1); slice C adds one CSS block + one optional prop, no new module |
| B9 | Screens imagined/approved before code for major UI; shapes wait for his end visual review; engineering fully Muse's | PROCESS + OPEN (his review) | Visual verdict still owed — see L3 |
| B10 | Ask Shady only important decisions, one at a time, short chat question; confirm understanding before a round, then decide the rest as he would | PROCESS | Held decisions listed in §L, one-at-a-time |
| B11 | Partner, not echo: explain unknowns in detail, own judgement, no report/emoji register, name personas plainly (organizer = host; door team = staff scanning) | PROCESS | Communication rule, coordinator-owned |
| B12 | Discussion, not literal orders: he thinks aloud; judge with him, don't flip the plan on every remark; never narrow a big message to one item; recording ≠ result | PROCESS | Audit-2251 was the line-by-line answer; this checklist re-checks it |
| B13 | Research + Waheed gate every surface: research how the best do it, state Waheed principles, screens before code, before/after his eyes judge; green tests alone never "done" | PROCESS | Applied per surface in slice C CSS header; acceptance still needs his eyes (L3) |
| B14 | Work never stops; pipeline always fed; notes scheduled without stopping work | PROCESS | Coordinator-owned |
| B15 | Learn from mistakes every round; name what went wrong + what changes | PROCESS | Round reports; harness failure taxonomy F1–F10 |
| B16 | Multi-commit pushes: intermediate CI red is not the verdict; final head is | PROCESS | Recorded 2026-12-11 lesson |
| B17 | Docs stay unified with live + repo reality | CLOSED by this slice (provisional until merge) | Stale current-state claims replaced by base `1d1f307` (CI #301) + migrations 000–043 in README/ARCHITECTURE/SECURITY/DEPLOYMENT/DESIGN/docs/production-readiness (+ its CSP row, now landed) /leftovers-audit follow-up; flag docs' stale `c3c0301`/CI #226 parenthetical updated; CHANGELOG gains the clarity→hardening-2 entry. Historical entries keep their heads, labelled history (CHANGELOG, leftovers body, team-workspaces-design, editor audit, backup-drill basis) — not current claims |
| B18 | If something is not possible, say which part; never fake it | PROCESS | Twin fidelity + Vision accuracy stated unproven (E4/E5) |

## C. What we are — market-readiness framing (audit §0)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| C1 | Event Management & Operations Platform linking organizer+guest+venue+ops team (audit 0.1) | CLOSED | `docs/account-model.md`; routes `/home /events /halls /door /invite /operator /team` |
| C2 | Not digital invitations, not just seat booking (0.2) | CLOSED | Modular engine + README headline now leads with Event Management & Operations Platform; seating named as one optional module |
| C3 | Focus: proving commercial readiness, not adding features (0.3) | PROCESS | Round shape since 2026-12-14 |
| C4 | Review what exists first, never rebuild finished work (0.4) | CLOSED | `docs/leftovers-audit.md` + AUDIT-2251 + this checklist |
| C5 | Name only real launch gaps; reliability / customer experience / commercial readiness first (0.5) | CLOSED | §M consolidated open list |
| C6 | Separate launch essentials from deferrable (0.6) | CLOSED | Audit launch/deferrable split, carried into §M |
| C7 | Demo stable and clean (0.7) | CLOSED | `demo-meridian-labs-annual-dinner`, badged samples, excluded from counts, guided try-it path on every demo host surface (`src/components/DemoBanner.tsx`, `tests/demo-guided-try.test.ts`); DF-87 PIN-less demo deferred to the very end by Shady — do not raise (L8) |
| C8 | No side tracks; ShadyReel separate, film last (0.8) | PROCESS | §N |

## D. Organizer experience (audit §1) + account-based access

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| D1 | Clear account + event start (1.1) | CLOSED | `/home`, persona doors → `/events/new`, register intent preserved |
| D2 | Stable professional identity, reused (1.2) | CLOSED | `organizer_profiles`, `/home/profile`, logo/brand colour contrast-checked |
| D3 | Reuse past events / templates / settings / venues (1.3–1.6) | CLOSED | Duplicate, `/templates`, profile defaults, My halls (versioned, calendar warn-not-block) |
| D4 | Many events from one place (1.7) | CLOSED | `/home` upcoming/past, needs-you aggregation |
| D5 | Team/permissions foundation (1.8) | CLOSED built, flip OPEN | Workspaces/members/role matrix + lifecycle/UI (D6) built, `TEAM_WORKSPACES` OFF by default (`src/lib/shared/team-mode.ts`); flip gated on domain/provider — owner: coordinator+Shady, own flip slice |
| D6 | Team flip completeness: rename/delete/transfer, role-change, OpenAPI team routes (1.9) | CLOSED built except OpenAPI — OPEN (named) | Rename/transfer/delete owner-only, events survive deletion as personal, transfer never zero/two owners (`src/features/team/workspaces.ts`, `src/app/api/team/workspaces/[id]/route.ts`, `tests/team-workspace-lifecycle.test.ts` 4/4 in this slice); per-member role-change route + TeamPanel role/rename/transfer/delete UI (`src/app/team/TeamPanel.tsx`, members/[accountId] route). Still absent: OpenAPI team routes — `grep -c /team docs/openapi.json` = 0. Owner: backend-data; when: team flip slice (correct while flag off) |
| D7 | Account-based organizer, NO secret management link as permission, ever (1.10) | CLOSED built, enforcement OPEN | `authorizeEvent` owner>team; legacy secret accepted only while `ORGANIZER_ACCOUNT_AUTHORITY` off; flip order now in `docs/flag-on-final-checklist.md` (audit gap closed on paper); enforcement waits flip chain §L |
| D8 | Client label vs workspace (1.11) | CLOSED label / OPEN workspace | Private client labels live; workspace = D5; pricing unit waits L1 |
| D9 | Four layers separate: account / organizer identity / occasion identity / ownership+permissions (8.3) | CLOSED | `docs/account-model.md`; identity rows grant nothing, only ownership authorizes |
| D10 | Everyone who creates has an account and returns to their occasions (8.2) | CLOSED built, enforce OPEN | Account home exists; registration-required enforcement = flip chain |
| D11 | Ordinary user never forced through pro features (8.4); professional reuses everything (8.5) | CLOSED | Persona-true defaults; confirmation-only calm path |
| D12 | Edit-in-place invitation, tap words/photo/music (8.6) | CLOSED (since audit) | Tap-to-type edit-in-place recorded live in market-gaps2 (MEMORY 2026-12-15); `tests/inline-edit.test.ts`, `src/components/settings/SettingsGuestPreview.tsx` in tree |
| D12b | Numbered section editor beside live preview (remove/add/reorder whole sections, autosave); storage quota guard; map directions must use host maps link/typed query, never a fictional built-in hall name | CLOSED | Lifecycle+editor round `168db9a` (MEMORY); `docs/storage-quota-lifecycle.md` in tree |
| D13 | Same link save-the-date → thank-you phases (8.7) | CLOSED | Post-event thank-you/keepsake guest state live in lifecycle round `168db9a` (MEMORY 2026-12-15) |

## E. Flexibility, personas, venue (audit §2–§3)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| E1 | One engine; hall/meals/seating/QR optional by data, never type flag; seating requires hall; type is preset label only (2.1–2.7) | CLOSED | Modularity tests; wedding confirmation-only / hall+3D no QR / full flagship all valid |
| E2 | Persona-true defaults, brain on; wedding = one link for all guests; off feature leaves no ghost step | CLOSED | `persona-true-defaults` skill in every brief; defaults tests |
| E3 | Persona worlds fully separated, zero clutter, one next step, calm premium; guest wins tradeoffs | CLOSED built / verdict OPEN | Doors/gallery/occasions separated; worlds-purity halls: no two offered halls share table geometry, no hall repeated under another name/colour (`tests/worlds-purity-halls.test.ts`); template finder is all-gallery only so persona worlds stay pure; Shady's eye verdict owed (L3) — design verdict honestly FIX-closer, not PASS |
| E4 | Occasion catalogue: engagement/katb kitab/henna/birthday/graduation/baby, each its own world (2.8) | CLOSED | 11 distinct occasion worlds + live samples recorded live 2026-12-15; `src/lib/shared/occasion-worlds.ts`, `src/components/invite/OccasionCeremony.tsx` |
| E5 | Music/photos/programme optional (2.9) | CLOSED / upload OPEN | Royalty-free tracks + licences doc, couple photos; R2 photo adapter built flag-OFF (H15) but host music upload still waits storage flip + rights — owner: frontend, when: storage flip |
| E6 | Hall create/customize/save/reuse (3.1–3.3) | CLOSED | `/halls/new`, editor, My halls with setups/past nights |
| E7 | 2D/3D twin quality (3.4/3.5) | CLOSED built / fidelity OPEN | 3D Option 1 live (explicit tap, 2D default, reduced-motion); aisle breathing room: cloth renders inside plan box, seat centres never move, standard-hall cloth gap >1.15 world units (`src/components/hall3d/geometry.ts`, `tests/ease-teddy-aisle.test.ts`); Option 2 held until Option 1 phone pass (recorded decision) |
| E8 | Photo-to-digital accuracy (3.6) | OPEN — named | Synthetic proof in `docs/twin-vision-proof.md`; real-photo side-by-side owed — owner: hall-twin-3d + Shady's hall photo; never claim photo-accurate until then |
| E9 | Mid-phone performance (3.7) | CLOSED gate / phone proof OPEN | `docs/perf-budget.md` + `tests/bundle-budget.test.ts` + CI bundle gate (since audit); real mid-range phone pass = L3 |
| E10 | D-HT3 3D first frame eye-level vs above (3.8) | SHADY | His phone decision; do not block building |
| E11 | Men/women halls (3.9) | CLOSED foundation / polish OPEN | Separate halls built: migration 043, guest sees only own hall, door lane refuses other hall (`docs/separate-halls.md`, `tests/separate-halls.test.ts`); per-hall twin/host names/bulk assign named open |

## F. Guest experience + ceremony verdict (audit §4 + 2026-12-15 phone pass)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| F1 | Fast, attractive, clear invitation (4.1) | CLOSED built / verdict OPEN | Ceremony round live `2770c90`: seal tap-to-enter, hero, countdown, programme, location, music, simple confirmation; his phone judgement owed (L3) |
| F2 | Shared link + individual/private links (4.2/4.3) | CLOSED | One-link wedding default, named couple link, per-guest token + revoke |
| F3 | RSVP / seat pick / entry adapt to settings (4.4–4.6) | CLOSED | Confirm/decline/rejoin, instant vs approval, QR/name/seatless entry |
| F4 | AR/EN/RTL quality (4.7) | CLOSED | i18n parity + language-purity test; R13b 390px label wrap — no longer found in tree search, treat as closed by ceremony copy purge; coordinator to confirm on merge |
| F5 | Mobile quality (4.8) | CLOSED built / proof OPEN | 390px harness `scripts/verify-screens.ts`; real-phone pass = L3 |
| F6 | Link lifetime promise view/reply/door (4.9) | CLOSED built, default-ON enforce | `src/features/access/link-lifetime.ts` + `src/lib/shared/link-lifetime-mode.ts` (off/shadow/enforce, grandfathered); recorded live flag OFF 2026-12-15, superseded by the 2026-12-17 activation round — unset = enforce (`src/lib/shared/flag-registry.ts` defaultOn), explicit off is rollback only; edit-window-by-package waits pricing (DEFERRED until platform finished) |
| F7 | Guest zero friction: no account/app/price (4.10) | CLOSED | Token only (A7) |
| F8 | Templates must not be one shape renamed; henna/graduation need focus; invitation must not expose internal copy ("no QR") | CLOSED built / verdict OPEN | 11 distinct worlds, guest jargon purged, recorded live; his eyes decide (L3) |
| F9 | Envelope seal opening ritual wanted (couple initials, tap to enter); brand monogram seal stays removed | CLOSED | `src/components/invite/WeddingCeremony.tsx` seal; verified live per MEMORY |
| F10 | Exploit our extra features inside each world; more creativity, animation, lovely details | CLOSED built / verdict OPEN | Ceremony fed by couple photos/programme/music/dress/location + hall/3D moment (ceremony2 `6d77f7d`), beauty + design-depth rounds since; his phone judgement remains the PASS (L3) |
| F11 | Henna countdown mismatched its displayed date (ceremony round) | CLOSED | Fixed in ceremony2 (MEMORY 2026-12-15); `sampleAt` derivation in `occasion-worlds.ts` |
| F12 | CI #238 failed on 12 stale guest-copy assertions (ceremony round) | CLOSED | Fixed in ceremony2; CI #239 + CodeQL #34 green at `6d77f7d` |
| F13 | Invitation shape still not real creativity (2026-12-15 afternoon verdict); platform researched/visual-fed as a whole system — editor, motion, animation, correct code — not patched note by note; his notes are compass, Muse researches/creates/organizes beyond them | CLOSED built / verdict OPEN | Beauty `4a9334d`, identity+engineering `df32cab`, design-depth `e54fbc1`, 3D/AI/permissions `6531c2a` since; honest verdict still FIX-closer, not PASS, until his eyes (L3) |

## G. Operations / door (audit §5)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| G1 | QR check-in, one door runtime (5.1) | CLOSED | `/door?event=<id>`, credential mandatory, demo exempt per DF-87 |
| G2 | Manual / name-list check-in (5.2) | CLOSED | Opt-in, mid-night lock, host-tells-guests never auto-send |
| G3 | Walk-ins (5.3) | CLOSED | Real guest row, idempotency, party-seat cap |
| G4 | Offline + sync correctness (5.4) | CLOSED | Outbox never slices unsynced ops, poison-entry isolation |
| G5 | Exception handling during event (5.5) | CLOSED | Approval gate, exception inbox, NeedsYou, second-scan entry time |
| G6 | Live ops dashboard (5.6) | CLOSED | 5-group dashboard, NightViz, catering freeze, print pack, night report HN1–HN5 |
| G7 | Door credential dies night+1 (5.7) | CLOSED built | Link-lifetime enforcement covers door close (F6), default-ON enforce since the 2026-12-17 activation round (unset = enforce, grandfathered; explicit off = rollback) |
| G8 | Real-PG door-race proof (5.8) | CLOSED (since audit) | CI `pg-race` job runs `scripts/pg-race-door.ts` concurrent check-in scenarios (`.github/workflows/ci.yml`) |

## H. Engineering / production (audit §6)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| H1 | Architecture + feature boundaries (6.1) | CLOSED | Feature modules behind `index.ts`, AST checker gated |
| H2 | No breaking old data/events (6.2) | CLOSED | Additive versioned migrations, grandfather backfill + rollback; Shady's event + two foreign events untouched (ids in MEMORY) |
| H3 | Permissions/security (6.3), organizer isolation (6.4) | CLOSED | Audit §6.3/§6.4 list; door credential, CAS races, CSRF, upload bounds; hardening 1–2 since: 110-route audit fixes — login timing enumeration, scrypt tamper refusal, fail-closed expiry, login-CSRF, unbounded bodies, missing rate limits (`tests/hard-a-security.test.ts`); full nonce CSP (H15) |
| H4 | PostgreSQL/concurrency (6.5) | CLOSED built / staging OPEN | Atomic booking proven, pg-race CI; hardening: pg tx release-exactly-once, pool error handler, operation-id advisory lock, ARRIVED regressions, offline outbox silent-loss fix, migration checksums + 042 FK-cascade indexes, SQLite/PG parity + xlsx bounds (`tests/hard-b-db-door.test.ts`, `tests/hard2-c-sqlite-xlsx.test.ts`); scratch-Neon/staging proof — owner: backend-data, when: before first paid customer |
| H5 | API contracts (6.6) | CLOSED except team | OpenAPI 3.1.2 generated, Scalar `/docs`, CI determinism; team routes still absent from openapi.json = D6 open remainder |
| H6 | Monitoring (6.7) | CLOSED built, activation DEFERRED by Shady | `GET /api/health` live-verified per MEMORY; Sentry wiring `src/lib/sentry.ts` OFF, no DSN; Shady deferred Sentry DSN + branch protection + uptime monitor himself 2026-12-15 until development finishes — do not raise before then (L5) |
| H7 | Logging (6.8) | CLOSED | Structured logger, redaction test, audit log |
| H8 | Backup/recovery (6.9) | CLOSED drill / cadence OPEN | `docs/backup-drill.md` measured PASS 2026-12-15 (basis `5ffa17e` labelled); hardening-2 backup freshness/RPO codes + counts-vs-tables validation + flag-readiness verdicts for all flags (`tests/backup-flags-hard2.test.ts`); scheduled off-site backup + monthly drill cadence — owner: coordinator, when: before first paying client |
| H9 | Docs = reality (6.10) | CLOSED by this slice (provisional) | See B17; production-readiness CSP gap row corrected to landed |
| H10 | No flag flip before requirements (6.11) + flip blockers named (6.12) | CLOSED held | A11 + §L flip chain |
| H11 | Repo security settings: secret scanning, Dependabot, CodeQL Advanced (6.13) | OPEN — DEFERRED by Shady | Branch protection deferred by Shady 2026-12-15 until development finishes; files SHA-pinned in tree; repo-side settings to verify when resumed, before market launch |
| H12 | PIN-oracle X2/X4/X5 re-judge (6.14) | OPEN — named | Owner: security-engineer; SECURITY.md records the doorPin budget closure; formal X2/X4/X5 re-judge still owed, next security pass |
| H13 | Broken/unrun tests + DB query load are launch risks, prove with numbers (2026-12-15 discussion) | CLOSED with numbers | Query explosion fixed: approvals 5,318→≤12, invite 149→≤16 (ceremony2); migrations 040–042 hot-path/FK/cascade indexes; CI #241 bundle red at `4a9334d` since lightened; check8+hardening `5ffa17e` CI #286 recorded green (MEMORY); base `1d1f307` CI #301 green (brief-given). Judge readiness by a month after real people enter |
| H14 | AI is part of the organizer journey, not decoration | CLOSED built | AI ask/write/do in the organizer journey (`6531c2a`), no automatic sending; teddy AI support: nameless teddy face replaces robot mark, first-visit "Lost? Ask me" hint (Arabic equivalent in ar dict) (`src/features/ai-assistant/icon.tsx`, `tests/ease-teddy-aisle.test.ts`); Stage 2/3 in agreed program order |
| H15 | CSP + object storage (hardening rounds) | CLOSED built, R2 flip OPEN | Full nonce CSP: script-src nonce+strict-dynamic, no unsafe-inline/eval prod, style-src unsafe-inline the one pinned exception (`src/lib/shared/csp.ts`, `src/middleware.ts`, `tests/csp-nonce.test.ts` 6/6). R2: zero-dependency SigV4 adapter behind `PHOTO_OBJECT_STORAGE=1` OFF default, data-URL fallback, venue-photo pilot (`src/lib/object-storage.ts`, `docs/object-storage-r2.md`, `tests/hard-c-object-storage.test.ts` 12/12). Flip OPEN: Shady's Cloudflare account + payment method on file even for free tier, quota accounting for `r2:` rows, backup/erasure/orphan semantics, hall/film/logo pilot extension, pricing re-verify — owner: coordinator+Shady, when: storage flip slice; no live R2 round-trip claimed |

## I. Market / commercial (audit §7)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| I1 | Shorten signup → first event (7.1) | CLOSED | Persona door → live sample → start-from-this → draft (on-device draft persistence, clarity remainder); occasions on homepage; template finder: two taps to one real starter, unknown answers never guess (`src/lib/shared/template-finder.ts`, `tests/check8-c-template-finder.test.ts` 8/8); guided demo try-it (C7) |
| I2 | Organizer self-sufficient, self-serve not manual done-for-you (7.2) | CLOSED built + automated rehearsal / real-client proof OPEN | Stranger-alone rehearsal automated through real route handlers under shipped config truth (`src/lib/shared/flag-registry.ts`): core account authority/team/link-lifetime default-ON (link lifetime unset = enforce, grandfathered), access lock (`ACCESS_LOCK_MODE`) OFF, staged default-off flags named (`AUTH_BETTER_ENABLED`, `PHOTO_OBJECT_STORAGE`, `AGENT_MODEL`; MCP no flag, no exposure) — not "flags OFF": register→confirmation-only wedding→edit→publish entry (ENTITLEMENT_REQUIRED by name)→guest RSVP, zero operator rows, second stranger sees nothing (`tests/stranger-alone-journey.test.ts` 2/2 in this slice); real first-client run — owner: coordinator, when: first real client |
| I3 | Wedding organizers / companies / conferences / venues / recurring organizers served (7.3–7.7) | CLOSED | Own door/world each, core four first, quiet occasions collapsed not deleted |
| I4 | Pricing shape (7.8) | DEFERRED 2026-12-23 until platform finished (reopened 2026-12-22) | Hybrid EGP founding amounts approved 2026-12-22 then reopened — live test amounts only, pricing DEFERRED 2026-12-23 until the platform is finished (organizer core, invitations niche, unit economics owed); manual-first, lock OFF; no price/lock change — pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts |
| I5 | Payment path (7.9) | OPEN — deferred by design | v1 manual activation; Paymob then Paddle; first money ≈ $20/mo hosting + $10–15/yr domain at first paying client; budget owner = coordinator at pricing decision |
| I6 | Real photography vs generated imagery (7.10) | OPEN — decision | Generated persona imagery, licences honest (`docs/imagery-licences.md`); replacement at his visual review |
| I7 | Trust furniture: plain price, refund, privacy, human help (7.11) | CLOSED built; price on /pricing (founding amounts) | /privacy + /help (+ approved refund terms 2026-12-22, shared with /pricing) linked from landing footer/signed-out home/sign-in, env-gated support contact, no invented price/email/address (`src/app/privacy/`, `src/app/help/`, `src/components/trust/TrustChrome.tsx`, `tests/trust-surfaces.test.ts` 6/6). /pricing states the EGP founding amounts (live test amounts, model reopened 2026-12-22, pricing DEFERRED 2026-12-23 until finished) (Entry 699 / Complete 1,999 / done-for-you 4,999 / organizer 2,999 / venue 2,499/mo after pilot) + lock-off/no-payment-yet truth (2026-12-22); founding amounts are test amounts, revised only from conversion evidence |
| I8 | Career model: anchor platform + small projects sold many times + Fiverr + global market | PROCESS | Context, not a slice; platform first |

## J. Platform admin — Shady's side (audit §9)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| J1 | Accounts / events / usage / storage views (9.1–9.4) | CLOSED | Operator overview aggregate, demo excluded |
| J2 | Subscriptions/entitlements (9.5) | CLOSED built / producer OPEN | Grant/revoke/refund/ledger/audit; subscription producer waits a free pilot (2026-12-21); manual-first payment, gateway later |
| J3 | Support (9.6) | CLOSED built (since audit) / D8 OPEN | Operator erasure queue + break-glass recorded live; `src/app/operator/OperatorErasureSupport.tsx`; support break-glass into client data (D8) still his decision — owner: coordinator+Shady, when: before first paying client |
| J4 | Security view (9.7), clear permissions + customer privacy (9.9) | CLOSED | Audit log, step-up, passkey readiness, aggregate-only overview |
| J5 | Statistics (9.8) | CLOSED / charts deferred | Aggregate overview; time-series after launch data exists — owner: frontend |
| J6 | Admin gaps named from what exists, not all at once (9.10) | CLOSED mostly | Export/erasure now built (`src/features/account-data/`, `src/app/home/profile/AccountDataPanel.tsx`); multi-admin roles + per-account quotas deferred — owner: security, when: before paid launch in a new market |
| J7 | Health/uptime for operator (9.11) | CLOSED endpoint / monitor SHADY | H6 |

## K. Design bar (Waheed + references)

| # | Note | Status | Evidence / owner |
|---|---|---|---|
| K1 | Emotion before features; first screen answers "whose night / what matters now" in <3s | CLOSED built / verdict OPEN | Ceremony + doors; his eyes (L3) |
| K2 | Measured 60-30-10 per persona world; gold everywhere is gold nowhere | CLOSED built | `--w-*` world vars per occasion; accent ≈10% by construction |
| K3 | One distinct element + one next step per screen | CLOSED built | Named per surface in slice headers |
| K4 | Choice diet: few curated choices, more behind a deliberate tap | CLOSED | Gallery families + quiet collapse; core four first |
| K5 | Visual guides to the one next step | CLOSED built | Composition per world |
| K6 | Calm, tactile, real imagery; physical motion over generic fades | CLOSED built / verdict OPEN | Core motion + design-depth material/light (`e54fbc1`); real photography = I6; his eyes decide (L3) |
| K7 | Decisions with named reason, never citation decoration; clothing e-commerce patterns do not transfer | PROCESS | Waheed accounting recorded honestly, applied as checks |
| K8 | Colours/design fully consistent, global/European premium; light+dark both judged | OPEN — verdict | Honest FIX-closer not PASS until his pass (L3) |
| K9 | Core-surface motion: scroll reveals, stagger, hover/press, reduced-motion safe | CLOSED | Landing, organizer home, dashboard header/stats, templates gallery; `tests/core-motion-slice-c.test.ts` |
| K10 | Clarity: entering must explain where you are / what next (Shady 2026-12-16) | CLOSED built / verdict OPEN | Wayfinding frame (brand, labelled destinations, active state, breadcrumb; RTL back-arrow flip, 44px toggles), one gold landing CTA, CmdK on /home as accelerator not nav replacement (signed-out carries no private data), per-route loading skeletons (guest/door get none), eyebrow/token consistency, draft persistence + recover exit, robots/sitemap (`tests/clarity-wayfinding.test.ts`, `clarity3-home-cmdk-exit-anchors`, `clarity3-loading-active`, `landing-hierarchy-clarity3`, `clarity-remainder-draft-xmas-recover`); his eyes remain PASS (L3) |

## L. Owed by Shady / held decisions — one at a time, never nagged

| # | Item | Status | Note |
|---|---|---|---|
| L1 | Corrected business model / final amounts | DEFERRED 2026-12-23 until finished — do not ask now | Shape 2026-12-21; founding amounts approved then REOPENED 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished (organizer core, invitations niche, unit economics owed); no price/lock change before then; blocks lock messaging only |
| L2 | Custom domain | SHADY | Flip chain step; ~$10–15/yr at first paying client |
| L3 | Phone/visual pass on ceremony worlds + core surfaces; D-HT3 3D first frame; real-phone camera/drag/3D | SHADY | The design verdict only he can give |
| L4 | Operator passkey ceremony (≥2 keys) + provider console setup (Google/Microsoft/Resend) | SHADY | Counting gate built, ceremony never faked |
| L5 | Free Sentry account + DSN; free uptime monitor on `/api/health`; branch protection | DEFERRED by Shady | Deferred by him 2026-12-15 until development finishes — do not raise before then. Code wired OFF; `docs/observability-setup.md` ready for when he resumes it |
| L6 | Change door PIN in the occasion's Night room for customer events (old compromised; reply "changed" only, never the PIN) | SHADY | Standing reminder |
| L7 | Excel BOM test; which camera page tested (`/checkin` vs `/door`); two foreign events question; hall photo for twin side-by-side | SHADY | Small owed answers, gathered not nagged |
| L8 | DF-87 demo door PIN-less decision | DEFERRED to very end | Do not raise until then |
| L10 | R2 flip: Cloudflare account/bucket + payment method on file (free tier), billing alert | SHADY | H15 pre-flip blockers; adapter OFF until then |
| L11 | Wedding RSVP confirmation | SETTLED 2026-12-22 | Case-based: instant by default, approval queue organizer opt-in (general link + limited capacity, controlled lists, VIP/paid, couple review); named/private-link always instant. Removed from Shady's open list |
| L9 | Flip chain order: platform finished → pricing recalculated → domain → provider → passkey → live backfill → staged flips (lock/auth/team/account-authority/link-lifetime), each live-verified | OPEN — gated | `docs/flag-on-final-checklist.md`; no step skipped |

## M. Consolidated OPEN list (nothing forgotten, each owned)

Launch-essential open: L2 domain (Shady), L4
passkey/provider (Shady), L9 flip chain (gated on L1/L2/L4), L3
phone/visual verdict (Shady — the design PASS, incl. clarity +
ceremony + 3D aisles), J3/D8 support decision (coordinator+Shady),
H8 backup cadence (coordinator, before first paying client), H4
staging-PG proof (backend-data, before first paid customer), I2
real first-client stranger run (coordinator; automated rehearsal
closed), E8 twin real-photo side-by-side (hall-twin + Shady's hall
photo), E10 D-HT3 first frame (Shady). L11 RSVP is SETTLED
case-based 2026-12-22 and is NOT in this open list.

Closed since the `2c5c9a6` refresh, with tree evidence above:
clarity K10/I1 (wayfinding, one gold CTA, CmdK, skeletons, draft),
CSP H15, hardening 1–2 H3/H4/H8 (+ migration 042), R2 adapter H15
(flip open L10), team lifecycle + role UI D6 (OpenAPI remainder
open), trust pages I7 (price copy waits L1), stranger rehearsal
I2 (automated), worlds purity E3, template finder I1, guided demo
C7, teddy AI H14, 3D aisles E7, docs stale-current sweep B17/H9.

Deferrable open (named, not launch-blocking): D6 OpenAPI team
routes (backend-data, team flip slice), E5 music upload (frontend,
storage flip), E11 separate-halls polish (twin per hall, bulk assign), I5 payment provider (waits L1), I6 real photography
(his visual review), I7 price copy (copy+coordinator, waits L1),
J5 operator charts (frontend, after launch data), J6
multi-admin/quotas (security, before paid launch in a new market),
3D Option 2 (waits phone pass), H12 PIN-oracle re-judge
(security-engineer), H15 R2 flip blockers (coordinator+Shady L10),
L5/H11 Sentry DSN + uptime monitor + branch protection (deferred
by Shady until development finishes), L6 door PIN change + L7
small owed answers (Shady, standing reminders, never nagged), L8
DF-87 (very end, do not raise), Figma fix.js Starter-limit residue
(visual-feeding method in use instead), ci.yml browser upload
(GitHub App lacks Workflows permission — coordinator), ShadyReel
film (last, no new build without his direction).

## N. ShadyReel — separate, never justifies a product choice

Character/method/format recorded in MEMORY.md (4 stills + one prompt,
Seedance 2.5 on Higgsfield, no Soul ID/LoRA, face QC side-by-side,
stills approved before video, ~30s 16:9 gold/black, Space Grotesk +
Inter, never invent logo/handle/testimonials/sales claims, never waste
credits). Film 3 v3 delivered, verdict unrecorded; 9:16 + 1:1 reframes
unfinished. Status: OPEN — deferred, platform first, no new build
without his direction. HyperFrames clone never run/built/opened.

## NOT done by this checklist

No live fetch, no GitHub/CI query, no flag touched, CRON_SECRET
untouched, no visual verdict claimed. CLOSED means evidence in this
tree or MEMORY's live record as stated; the coordinator's merge, final
CI run number, and live check remain the proof of shipped.
