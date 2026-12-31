# Leftovers audit — whole program vs head c3c0301 (CI #226) — HISTORICAL base, superseded by follow-ups below (latest: 2026-12-23, CI #482 literal Failure at `cafffec`, CI #483 QUEUED result unclaimed)

Date: 2026-12-14. Updated in market-readiness round 2, slice D
(health endpoint + docs sync), on top of the design3-round audit at
`cf0ad62` (CI #220) whose per-section evidence below still stands
where not superseded here. Classification: **DONE**, **OPEN**,
**DEFERRED** (parked by a recorded decision, with its trigger),
**SHADY** (only Shady can do/decide it).

## Follow-up 2026-12-25 — finishing pass (pushed `1911fa57fe84` 2026-12-25; heading corrected REC-0 2026-12-28 — current status lives in `docs/STATUS.md`, this audit is historical detail)

Remote head `8a26f3e`, CI #515 literal Success (coordinator-provided).
Finishing lanes 1–4 are done **locally only** until the final push +
final-head CI + live EN/AR verification: studio draft publish
idempotency (migration `054-studio-create-operation.sql`; migrations
now `000`–`054`, next free `055`), a silent-failure sweep across 48
files (load/save failures surface honestly), and public/organizer +
guest/door design fixes. Standing truth unchanged: pricing DEFERRED
until the platform is finished, live amounts are test amounts, lock
OFF, no payment taken, no payment number displayed; RSVP settled
case-based (instant default, approval queue organizer opt-in,
named/private-link always instant); door PIN header-only
(query-string fallback removed); email fail-closed, no sender;
`WEBHOOK_MASTER_KEY` production set-state not verified in this pass
(last recorded 2026-12-18: unset) — webhook delivery fails closed
when unset/short and no live delivery is claimed; MCP no exposure,
every `tools/call` refused; axe manual-local only (local `ci.yml`
axe step unpushed, excluded from the final push — not a CI gate);
guest-token HIGH narrowed, NOT closed (operator backfill/soak/
contract/backup rotation owed). Verdict stays FIX-closer, rating
zero until Shady's eyes/phone. Everything below is dated lineage.

## Follow-up 2026-12-23 ~09:49 — CI #482 literal Failure, CI #483 QUEUED

Union23 `9a8e8e5` CI #480 literal Success; Parallel24 `6b199c0`
CI #481 literal Success; Inventory25+26 head `cafffec` CI #482
literal Failure (one brittle PIN substring assertion, no PIN
leaked). Root fix + Silent26/Motion package (24 files) pushed
after Shady tapped while present; CI #483 QUEUED — result
unclaimed, coordinator monitors the literal alone. Live EN/AR
mobile + Shady eyes/phone still owed; gate 10/10 RED. RSVP
SETTLED case-based; pricing DEFERRED until platform finished,
lock OFF, no payment taken; axe manual-local only, CI wiring
held; token HIGH narrowed NOT closed; email fail-closed.

## Follow-up 2026-12-23 — head `a97d4a5` (CI #478 literal Success; pricing DEFERRED until platform finished, lock OFF) — superseded by follow-up above

Supersedes the 2026-12-22-late follow-up heading below (Cards22 `4e08c04` CI #476 literal Success; Eleven22 `d241537` CI #477 literal FAILED; root fix+Delete22 `a97d4a5` CI #478 literal Success). Pricing: reopened 2026-12-22, DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts — not an open decision ask; live test amounts only, lock OFF, no payment taken, no payment number invented. RSVP SETTLED case-based; axe manual-local only, CI wiring held, no CI claim; token HIGH narrowed NOT closed; email fail-closed. Verdict FIX-closer until Shady eyes/phone.

## Follow-up 2026-12-22 late — head `4e08c04` (Cards22; CI #476 literal Success — superseded by follow-up above)

Lineage since the follow-up below: CI #471 literal Success at
`f3380ca`; teddy-cards head `9f341c3` CI #472 literal Success;
axe head `5484303` CI #473 literal FAILED (test job:
`test:a11y` classified "ci" while the ci.yml step is held for
workflow permission — root-cause classification fix, no test
weakened); union fix pushed at `15ed9b6`; Cards22 head
`4e08c04` was the head then; CI #476 literal Success, superseded by `a97d4a5`/CI #478 above.
Current truth, unchanged: access lock OFF, no payment taken yet,
no manual-payment number given/invented/displayed; founding
amounts are live test amounts only (business model reopened
2026-12-22 19:24 EET, organizer core, invitations niche, unit
economics owed, no price/lock change — pricing DEFERRED by Shady 2026-12-23 until the platform is finished);
refund policy approved 2026-12-22; email fail-closed, sender/
domain decision open, no email journey claimed; guest-token
HIGH narrowed, NOT closed (operator backfill/soak/contract/
backup rotation owed); axe-core gate adopted manual-local only
(`npm run test:a11y`), CI wiring held on workflow permission,
no CI claim; teddy operation cards landed (approval stays the
organizer's tap, no auto-send, never a suggestion chatbot);
RSVP SETTLED case-based (instant by default, approval queue
organizer opt-in, named/private-link always instant) — removed
from every open/Shady list. Verdict FIX-closer, rating zero
until Shady's eyes/phone PASS; stranger-alone and real-phone
door proofs still NOT RUN.

## Follow-up 2026-12-22 — cohesion system slice (base `c15957e`; CI #469 failed, superseded: CI #471 literal Success at `f3380ca`, teddy-cards head `9f341c3` CI #472 literal Success)

Delete/merge cleanup, no redesign: orphan CSS (57 globals + 7
identity dead classes, 4 orphan keyframes), 11 nowhere-referenced
dictionary keys (61 test-only keys stay until their pinning
tests retire with their surfaces — deleting them first broke
tsc and ~40 pinning test files, root-caused in this slice), last eight hand-rolled share
cards moved to the one `publicShareMetadata` helper, two orphan
alpha tokens, `/pricing` added to bundle budgets, SEO doc
truth refreshed. Remaining named debt from this audit:
test-pinned CSS classes with no component (`.ds-hero-panel`,
`.host-masthead`, `.night-viz-centre`, `.stat-ledger`,
`.attendance-fill`, `.core-stagger`, `.persona-door`,
`.proof-trust`, door/ds-occ-thumb/world-hero families) retire
only with their pinning tests; raw hex in TSX is data palettes,
SVG art, canvas/print and meta theme colours (var() cannot
reach them) except the wedding-ceremony module gradient stops
and a few component inline colours owned by the public/
organizer slices — listed, not touched here. Exactly gated,
not implemented by this slice: guest-token phase 2 operator
backfill/soak/contract/backup rotation; email sender + custom
domain/SPF/DKIM; access lock flip (off, no payment taken yet);
Better Auth providers/passkeys; MCP public exposure; Neon
restore drill; branch protection/Sentry/uptime (deferred by
Shady); DF-87 demo door PIN (very end); Shady eyes/phone PASS
(verdict FIX-closer, rating zero until then).

## Follow-up 2026-12-17 — agentic8 slice C (base `36d19ca`, CI #319)

Current base is `36d19ca` (CI #319 green, brief-given); migrations
`000`–`045` (next free `046`). Docs current-state lines and flag
inventories refreshed to this base, including `AGENT_AUTOMATION`
(separate from `AGENT_TOOLS`; automation core + durable outbox,
migration 045, domain emit wired flag-off, no worker/route — the follow-up
below wrongly grouped it under `AGENT_TOOLS`). Every flag stays
OFF; MCP unexposed; Lighthouse is not load proof. Historical
sections below keep their own heads; classification unchanged.

## Follow-up 2026-12-17 — agentic7 slice D (base `16e0653`, CI #317)

Current base is `16e0653` (CI #317 green, brief-given); migrations
`000`–`045` (next free `046`). Since the follow-up below: separate
halls (043) + Lighthouse/maps, persona-true signed-in home, and
the agentic rounds (agent tools/approvals/analytics/automation
behind `AGENT_TOOLS` OFF, migration 044; MCP preparation unexposed;
SEO/AEO/GEO + solution/Egyptian local pages; growth measurement;
explained counters; personalized invitations; screens-depth
passes). Root/docs current-state lines refreshed to this base;
historical sections below keep their own heads. Launch essentials
vs deferrable classification below is unchanged; no flag flipped.

## Follow-up 2026-12-16 — check11 slice B (base `1d1f307`, CI #301)

Supersedes the forgotten-docs base below: base is `1d1f307`
(CI #301 green, brief-given). Check11 slice B: ai scope-context
drained from both organizer legacy shims to app composition
(shim importers 38 → 36, 8 shims remain — inventory in
`docs/feature-boundary-audit.md`); insider terms purged from
docs prose (management link / helper / save into your account;
internal identifiers unchanged). Historical sections below keep
their basis commits, labelled as history.

## Follow-up 2026-12-16 — forgotten-docs (base `d05fcbe`)

Supersedes every "current" head/CI claim below: base is `d05fcbe`
(head given in brief; this tree is not a git checkout and no CI
number was given, so none is claimed). Since slice C: clarity
(wayfinding/one gold CTA/CmdK/skeletons/draft), full nonce CSP,
hardening 1–2 + migration 042, R2 adapter (flag OFF, pre-flip
blockers in `docs/object-storage-r2.md`), team lifecycle + role UI
(flag OFF; OpenAPI team routes still absent), trust pages
(/privacy, /help), stranger-alone rehearsal, worlds-purity halls,
template finder, guided demo, teddy AI, 3D aisles. Consolidated
open list: `docs/notes-checklist-20261215.md` §M. Historical
sections below keep their basis commits, labelled as history.

## Follow-up 2026-12-16 — slice C (base a9689b7, CI #262)

Supersedes the launch-essential framing above where it conflicts;
historical sections keep their basis commits.

- Test inventory measured at this base: 107 API route files / 199
  exported methods, 364 Vitest files, zero TODO/FIXME in src+tests+
  scripts, one unconditional `it.skip` (shell scope-change client
  state, browser-verified) plus `skipIf` guards for jsdom/openssl/
  real-Postgres environments. Every route path is mentioned by some
  test; the real gap was route *wrappers* never imported (library
  tested, HTTP auth/CSRF/scoping not). Closed for the highest-risk
  set in `tests/ready-c-route-isolation.test.ts`: halls
  collection/conflicts/photo, client-label, host walk-in decisions,
  guest waitlist/opened, keep-apart, seating — anonymous, stranger,
  cross-account, cross-event, CSRF and concurrency cases. Remaining
  unimported methods are 405 stubs (pinned by api-405-json) or
  flag-OFF staged routes.
- Bug found by those tests and fixed: cross-event walk-in decision
  returned 500 INTERNAL_ERROR; now 404 NOT_FOUND, same answer
  whether the guest exists on another event or not at all.
- Backup drift fixed: `src/lib/backup.ts` header said 45 tables /
  "21 moments"; actual BACKUP_TABLES is 46. Header inventory now
  names the post-Wave-5 tables and a pin test asserts header ==
  BACKUP_TABLES == live schema minus `schema_migrations`.
  `docs/backup-drill.md` also contradicted the code on door
  credentials (hash rides the events row; only pre-036 backups
  restore fail-closed) — corrected.
- Crawler policy was absent: added `src/app/robots.ts` +
  `src/app/sitemap.ts` (public pages only; invite/door/host/
  operator/api disallowed) and one shared `siteBase()` helper
  replacing two duplicated copies in the invite pages.
- Current-state heads in README/ARCHITECTURE/SECURITY/DEPLOYMENT/
  production-readiness updated to a9689b7 / CI #262.
- Still open, engineering-owned, no decision needed: full CSP
  script-src nonce round (named in production-readiness), legacy
  shim deletions as callers move, team flip residue behind its
  flag. Everything else above stands as classified.

## Launch essentials vs deferrable (the market-readiness split)

**Launch essentials** — the product cannot charge or flip flags
without these; everything else waits behind them:

1. Corrected business model + final amounts (shape approved
   2026-12-21, founding amounts approved then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then, manual-first).
   Blocks lock flip messaging, not engineering.
2. Custom domain (SHADY): passkey RP ID, magic link, Resend
   SPF/DKIM, OAuth redirects move in one coordinated step.
3. Operator passkey enrolment (SHADY + ceremony build): ≥2 keys
   enrolled and verified before the lock enforces; counting gate
   built, ceremony honestly absent, never faked.
4. Provider console setup (SHADY): Google/Microsoft/Resend per
   `docs/provider-setup-checklist.md`; secrets console→Vercel only.
5. Grandfather backfill execution (coordinator word, scratch
   rehearsal first), then staged flag flips in
   `docs/flag-on-readiness.md` order — access lock, Better Auth,
   team workspaces, account-based authority
   (`ORGANIZER_ACCOUNT_AUTHORITY`, ordered AFTER auth and team —
   `docs/flag-on-readiness.md` account-authority section; its
   readiness-script verdict is a named deferrable gap, owner
   devops) — each live-verified, rollback = flag OFF. OpenAPI for
   `/api/team/*` lands in the team flip slice.
6. Shady's phone pass + final visual review (D-HT3 first frame
   included) — shapes wait for his eyes by standing order.
7. Uptime monitor pointed at `GET /api/health` (free tier) —
   owner: Shady (operator) receives alerts, devops engineer
   maintains setup (`DEPLOYMENT.md` Monitoring). Endpoint exists
   (slice D); monitor + alerting do not yet. Sentry deferred by
   decision (no paid services; Shady DSN decision).
8. First backup-restore drill + monthly cadence (owner: Shady as
   operator, devops maintains procedure; `DEPLOYMENT.md`
   Database). No drill claimed until its record exists.

**Deferrable** — named, owned, not launch-blocking:

- Subscription producer: `kind='subscription'` is named in the
  entitlement shape with no producer; built only if the pricing
  decision chooses subscription. Checkout providers (Paymob, then
  Paddle), invoices/tax beyond the ledger, commercial register
  (only if forced), fees exception (v1.5) ride with it.
- Support break-glass D8 shipped narrow (market-gaps2 slice B,
  migration 039): per-event read-only counts grant, reason +
  step-up, 60-minute ceiling, expiry/revoke enforced at use,
  both audit trails. Anything wider (guest-level view,
  impersonation, mutation) stays deferred by decision.
- Account suspension, self-serve data export, storage/usage
  quotas: no producer today; operator overview counts are the
  visibility that exists. Built when a real customer needs them.
- Team flip residue: workspace rename/delete/transfer, member
  role-change endpoint, admin-assign, member display names.
- Magic link + host passkeys (after domain), Facebook login,
  host music upload (file storage + rights), pgvector/RAG.
- Real photography replacing generated persona imagery (licence
  decision), 11 registered legacy shims (deletion triggers
  recorded), DF-87 demo-door decision at the very end.

## Superseded since cf0ad62

- Docs-sync residue (§9 §12.4) + audit E stale-docs gap: CLOSED
  by slice D, owner docs-engineer — README, ARCHITECTURE,
  SECURITY, DEPLOYMENT, flag docs and this audit now describe
  `c3c0301`/CI #226 platform + account-based reality (occasions
  ×10, account authority flag OFF and in the flip order, operator
  overview, health endpoint, monitoring/backup owners); no
  `b638e7ed`-as-live or staged-not-live framing remains in
  current-state docs. Historical sections keep their basis
  commits and are labelled historical.
- R13b label (§8): FIXED in tree — `pending: "Awaiting reply"`.
- Check-in PIN oracle (§9): CLOSED — failed PIN on
  `POST /api/checkin` spends the shared `doorPin` budget;
  SECURITY.md updated to say so.
- Market round merged (slices A+B+C → `c3c0301`): operator
  overview, self-serve journey repairs, door/ops reliability.
- Health endpoint: `GET /api/health` built in slice D (this
  package; live only after push + CI-green + live verification).

## Method and its limit (honest)

- Base verified as remote head: `cf0ad6291ab2738c98014e92ef82037bfc6a8f60`
  "CI: oasdiff SHA pin", on top of `85daccd` "Persona imagery" and
  `7635040` "Design2: persona imagery, live previews, NightViz, Cmd+K,
  envelope physics, operator recovery, flag readiness".
- Per-file fetch at that ref (GitHub `get_file_contents`, blob SHA checked
  against the returned text): `.github/workflows/ci.yml`,
  `.github/dependabot.yml`, `.github/workflows/codeql.yml`, `README.md`,
  `SECURITY.md`, `DEPLOYMENT.md`, `ARCHITECTURE.md`, `DESIGN.md`,
  `docs/flag-on-readiness.md` — all 9 blob-match.
- The provider then returned HTTP 429; per standing rule that is a hard
  stop, so no further GitHub requests were made in this audit. Remaining
  source evidence is from the design2-round merged tree (the tree that
  produced `7635040`), which differs from base only by the two named
  commits above (persona imagery files; oasdiff pin in ci.yml — the pin
  itself was fetched and verified, see §9). Anything that could have
  changed in those two commits and was not fetched is marked as such.
- Live check: homepage fetched 2026-12-14 ~16:40 UTC — persona door
  ("Who is tonight for?"), live demo, invitation journey steps render.
  No live writes, no test data, no secrets touched. CRON_SECRET untouched.

## 1. Feature boundaries — DONE, with named residue OPEN

DONE: 17 feature modules under `src/features/` behind `index.ts`
(access, ai, ai-assistant, auth, checkin, demo-samples, door, door-rush,
events, guests, halls, host-calm, organizer, seating, team, templates,
wedding-film). Checker is AST-based (TypeScript compiler API, rules
R0–R7) — `scripts/check-feature-boundaries.mjs`, gated by
`tests/feature-boundaries.test.ts`. This closes guardrails §12.5's
"regex-based" half; its limits are named in the checker header and in
`docs/feature-boundary-audit.md` (path-arithmetic resolution, computed
dynamic imports in tests/scripts exempt from R7, index surface is a
review decision).
OPEN (named, owned by the boundaries program): 11 registered legacy
shims remain (`LEGACY_SHIMS` in the checker; inventory table in
`docs/feature-boundary-audit.md`). Each is a pure re-export enforced by
R5; deletion triggers are recorded per shim (caller rows landing, or a
checker internal-module concept for the ruled-permanent ones:
keep-apart, seating-rules, events). Not a violation — recorded wiring.
OPEN (small): no ESLint boundary rule (recorded decision: script gate
ships; ESLint would be a new dependency needing coordinator decision).
Legacy `src/lib` cycles are recorded, not gated (R6 gates features only).
The old "rows 6–7" framing is superseded: rows landed through Wave 4 /
Track B / AI consolidation (README roadmap); what remains is the shim
inventory above, not whole rows.

## 2. OpenAPI — DONE, team routes OPEN by design

DONE: OpenAPI 3.1.2, `docs/openapi.json` with 76 paths, generated from
Zod (`zod-openapi` 5.1.1 pinned), Scalar `/docs` public read-only,
Try-it off, CI `openapi` job (generator determinism, Redocly lint+bundle,
secret scan, oasdiff breaking-change gate — now SHA-pinned, §9).
OPEN: `/api/team/*` is absent from the spec (verified: no team/demo
paths among the 76) — documented in `docs/team-workspaces-design.md` §9
and `docs/flag-on-readiness.md` as "OpenAPI for team routes at flip
time". Correct while the flag is OFF; must land in the flip slice.
No other contract gap is claimed: route coverage + secret scan run in
`tests/openapi.test.ts` per ci.yml comments (not re-run in this audit).

## 3. Host needs HN1–HN5 — DONE in code; live proof is CI's, not re-run here

- HN1 chasing: guest-row send/remind (`src/components/guests/guest-send.ts`; Rebuild38 deleted the duplicate SendQueue),
  `src/lib/shared/host-needs.ts`, per-guest opened tracking
  (`src/app/api/invite/[token]/opened/route.ts`), remind-only-pending,
  manual sending only (constant). DONE.
- HN2 door approval gate (C#10): unapproved general-link guest refused
  at door as "waiting for approval", excluded from arrived/expected —
  `ApprovalQueue.tsx` + door logic; D-HN1 recorded. DONE.
- HN3 post-event report + no-show follow-up: `NightReport.tsx`,
  migration 033 (host-needs). DONE.
- HN4 guest search + bulk edit: dashboard filter/search/bulk (README,
  five-group dashboard). DONE.
- HN5 seat-by-seat catering sheet: `MealCounts.tsx`,
  `CateringFreeze.tsx` (freeze + live diff, draft never auto-sent),
  print section. DONE.
Caveat: this audit did not re-run the suite; "done" = present at base +
CI #220 green per brief + live homepage renders. Behavioural proof
remains the suite/CI record, not this document.

## 4. Hall twin — DONE as built; fidelity verdict + D-HT3 remain SHADY

DONE: 2D twin + 3D Option 1 (hero button, "See my table in 3D" after
pick, 2D default, explicit tap), `src/components/hall3d/`
(CameraRig/Hall3D/Hall3DView/geometry), vision count with 30s timeout,
fidelity tests (`tests/hall-twin-fidelity-wave4.test.ts`), see-from-seat
present in invite flow. Option 2 HELD by decision until Option 1 live +
Shady's phone pass; Option 3 not under consideration.
SHADY: D-HT3/D8 first frame (eye-level at door vs from above) — his
phone decision, still owed. Real-phone pass (camera feel, 3D frame
rate, finger drag, vision count on his own hall photo) still owed.
OPEN (process, not code): twin-vs-photo fidelity is judged against real
hall photos per build; no new fidelity claim is made here.

## 5. AI stages 1–3 — DONE in code; provider limits are a standing constraint

DONE: Stage 1 writing assistant (drafts, host approves/sends, never
automatic), assistant panel on host pages (robot icon, panel over page,
no icon on door), AI event creation (editable proposal, one gold tap
creates, chat never writes), Stage 2 guest Q&A
(`src/app/api/invite/[token]/ask/route.ts`, `GuestAsk.tsx`,
`src/lib/shared/guest-qa.ts`; own record only, "I don't know"
first-class), Stage 3 organizer query (`src/features/ai/query.ts`,
`query-phrasing.ts`, `tests/ai/org-query.test.ts`; structured tools,
numbers cited). Night-producer cards (`ProducerCards.tsx`,
`src/lib/shared/night-producer.ts`) present. Paste-and-organize present.
Standing constraints (not leftovers to "fix"): free-tier Gemini limits
(RPM 15 / TPM 250K / RPD 500, no billing), minimisation (names/event
details only, never phones/codes), rate limits + 90% budget-guard
shedding, 90-day ai_requests retention, no AI for helpers v1, demo
organizer-query off. Killed ideas stay killed (generic chat/personality,
predictions, RAG, image generation, AI on door, voice agent).
DEFERRED by design: pgvector/RAG (only if a later stage needs it, RLS
with it); host music upload (waits for file storage + rights
confirmation; royalty-free tracks ship in `public/music/`, licences in
`docs/music-licences.md`).

## 6. Team / companies — built, flag OFF; flip is OPEN and gated

DONE (staged): migration 035, workspace/member/invitation model,
deny-by-default role matrix, routes + `/team` UI wired behind
`TEAM_WORKSPACES` (exact "on" only; off = 404s, zero behaviour change,
`src/lib/shared/team-mode.ts`), verified-email invite accept
(SECURITY.md, `tests/close-secB.test.ts`), client label (029) stays a
private tag, not a company entity.
OPEN (doc's own list, `docs/team-workspaces-design.md` §9): workspace
rename/delete/transfer endpoints; member role-change endpoint (removal
is wired); admin-assign; Better Auth organization-plugin adoption
decision (auth round); operator D8 completion; OpenAPI for /api/team/*
at flip; per-seat/workspace pricing (pricing model reopened, §11);
member display names (role only shown; emails not exposed).
Gate: flag flip only via `docs/flag-on-readiness.md` order, after
email verification reality + readiness checks. Nothing flips itself.

## 7. Access lock + auth modernization — built, flags OFF; flip chain OPEN

DONE (staged): lock machinery (one private draft, pass consumed at
publish, pass attaches to event, tiers 120/300/600 in
`src/lib/shared/pricing.ts`), activation codes (027), operator step-up
(025) + grant/revoke/refund with audit, grandfather backfill machinery
with dry-run + rollback (`scripts/access-backfill.ts`), flag parsing
fails toward OFF (`src/lib/shared/access-mode.ts`), README/DEPLOYMENT
state all three flags OFF in production. Better Auth staged (034,
`AUTH_BETTER_ENABLED` off; Google/Microsoft/email-password v1 design,
no auto-link by unverified email). Operator recovery + backup carrying
door-credential hash landed in design2 (SECURITY.md door-credential row;
`tests/design2-security-operator-recovery-backup.test.ts` named there).
OPEN, in flip order (`docs/flag-on-readiness.md` NOT-done list):
custom domain (passkey RP ID + Resend + magic link); operator passkey
enrolment/verification ceremony (≥2 keys; counting gate built,
`docs/operator-passkey-design.md` — ceremony honestly absent, never
faked); provider console setup (SHADY, `docs/provider-setup-checklist.md`
— secrets console→Vercel only, never chat); live grandfather backfill
execution (coordinator word, scratch rehearsal first); pricing model
decision (§11); OpenAPI team routes (§2). Rollback at every stage =
flag OFF. Guest/door never see price/lock/registration — constant.
DEFERRED: magic link + passkey for hosts (after custom domain);
Facebook login (later); Paymob then Paddle checkout (v1 = manual
activation, `docs/activation-runbook.md` NOT-done: Paymob/Paddle,
subscription billing, invoices/tax beyond ledger, commercial register
only if forced, fees exception v1.5).

## 8. Design gaps — design2 landed; verdict + phone pass SHADY

DONE at base (commit `7635040` + `85daccd`): persona imagery
(`public/imagery/{weddings,companies,conferences,halls}.jpg`, licences
in `docs/imagery-licences.md` — generated imagery, not real
photography), live template previews, NightViz chart
(`src/components/dashboard/NightViz.tsx`), Cmd+K
(`src/components/host-menu/CommandPalette.tsx`), envelope physics in
invite flow, "Arch & Night" v2 system (`DESIGN.md` fetched at base),
persona worlds separated, one-link wedding default, named couple link.
OPEN (honest residue): (a) real photography vs generated imagery —
still generated; replacing with licensed real photos is a design/
licence decision, not claimed done. (b) `docs/creative-followup-
decisions.md` R13b: "WAITING FOR A REPLY" wraps mid-phrase at 390px —
verified real in that doc, correct fix is a shorter dict label
("Awaiting reply"); not verified fixed at base in this audit (dict
file not fetched due to the 429 stop) — classify OPEN-unverified,
one-line fix, owner frontend. (c) Component token migration: gold
token scale exists (`--gold-1..` in globals.css, design-system.css);
whether every gold-text site migrated was not re-audited here — do not
claim either way. SHADY: final visual review + phone pass (shapes/
views wait for his end review by standing order; engineering does not
block on it). Design bar remains Mithaq/Dribbble-class, study never
copy; last recorded verdict was FIX-closer, not PASS — no new verdict
is issued by this audit.

## 9. Guardrails proven issues (§12) + security list (§13) — DONE at base, exceptions named

§12.1 Idempotency payload mismatch: DONE — `replayOrConflict` in
`src/features/checkin/checkin.ts` compares resolved guest + method +
event scope, same id/different payload = CONFLICT (409-class), walk-in
namespace cross-use also conflict; identical replay returns original.
§12.2 Silent check-in loss: DONE — `src/lib/checkin-queue.ts`: 200 is
a warning threshold + drain batch size, oldest unsynced ops are never
silently sliced away (header documents the old defect and the fix).
§12.3 PG race tests in CI: DONE — fetched ci.yml has a `pg-race` job
(PostgreSQL 16, `npm run test:pg-race`, localhost-only guard).
§12.4 Stale docs: MOSTLY DONE, residue OPEN — README/DEPLOYMENT cite
migrations 000–036 (fetched, correct at base); no Prisma claim found in
fetched docs. Residue: README "Roadmap / Testing" still frames
`b638e7ed` (Wave 3, CI #188) as "live" and Wave 4/Track B as "staged,
not live", and test count (3,196) is the close-round count — stale
framing at cf0ad62/CI #220. SECURITY.md "What is NOT yet protected"
still says host secret travels in `?host=` and CSRF covers cookie-auth
only, while §13.6 (secret out of URL, cookie+CSRF) is recorded landed
in the close round — doc contradicts shipped behaviour; needs a docs
sync pass, claims only what is implemented. Also SECURITY.md CI row
says CodeQL/Dependabot "ship in the upload package" while both files
are now in the repo at base (fetched) — same sync pass.
§12.5 Checker limits: DONE as §1 (AST + named limits + shim inventory).
§13 security list: DONE per close round + design2 (door credential
mandatory, migration 036, demo exempt; host-secret provisioning proof;
CAS races; reset single-use; secret out of URL; verified email for
team; Actions least-privilege + full-SHA pins — fetched ci.yml:
checkout/setup-node/upload-artifact/oasdiff all full-SHA pinned,
oasdiff pin is exactly base commit cf0ad62, closing the last named
exception; upload bounds; docs sync — with the §12.4 residue above).
Named exceptions still OPEN: (i) private-repo CodeQL needs GitHub
Advanced Security to surface results (workflow file present and
SHA-pinned; whether it runs green on the private repo is a repo-
settings fact this audit could not verify — 429 stop); (ii) secret
scanning / push protection / Dependabot alerts are repo settings, not
files (dependabot.yml header says so) — SHADY/coordinator settings
check owed; (iii) legacy no-proof events: operator recovery landed in
design2 per commit message + SECURITY.md test name — classify DONE-
in-code, live proof owed at next live verification; (iv) pre-036
backups restore fail-closed without door credential (by design,
SECURITY.md) — host creates fresh door link; not a defect.
SECURITY.md PIN-oracle item (X2/X4/X5, "not yet built"): door
credential is now mandatory on door APIs, which changes that surface;
whether the oracle item is closed or merely superseded is NOT proven
here — owner security to re-judge and update the doc either way. No
bug is claimed.

## 10. DF-87 / DF-88

DF-88: DONE in code — migration 026 deletes the one orphaned scratch
event by exact id, tombstone-first, owner-saved guard; fresh DB =
zero rows. Live execution rides the normal migrate-at-deploy path
(migrations 030–036 recorded applied in DEPLOYMENT.md; 026 predates
them). No action.
DF-87: DEFERRED to the very end by Shady's recorded decision — demo
door stays PIN-less/credential-exempt (sample data only;
`src/lib/door-credential.ts`, `tests/demo-explore.test.ts` pin the
behaviour). Do not raise until the end. Not a defect.

## 11. Pricing DEFERRED 2026-12-23 until finished / domain — blocking flips not building, pricing not an open ask

- Pricing shape: approved 2026-12-21; founding amounts approved
  2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then (Entry 699 / Complete 1,999 per occasion,
  done-for-you 4,999 total, organizer 2,999/event, venue
  2,499/month after free pilot; manual InstaPay/Vodafone Cash
  first). Internal caps 120/300/600 size passes; no amount
  gates a feature. Refund terms APPROVED 2026-12-22 (see
  activation runbook); final amounts deferred until platform finished + cost recalculation; lock
  off, no payment taken yet. Blocks: lock flip messaging.
- Custom domain: SHADY's later decision; blocks passkey enrolment,
  magic link, Resend SPF/DKIM, OAuth redirect move (one coordinated
  step, `docs/provider-setup-checklist.md`).
- Provider console setup: SHADY (Google/Microsoft/Resend per checklist;
  reply "done" + expiry only, never secrets).
- D-HT3 3D first frame + phone pass + final visual review: SHADY (§4, §8).
- Standing Shady actions (reminders only, do not nag): door PIN change
  for customer events (reply "changed" only, never the PIN); Excel BOM
  test; door-picker confirmation; which camera page(s) tested
  (/checkin vs /door); two foreign events question (leave untouched
  meanwhile); repo security settings check (§9 ii).
- Market/Fiverr/pricing-film: DEFERRED to the end by program order
  (market last; ShadyReel separate, never justifies product choices;
  no ShadyReel build without his direction).

## 12. Whole-program order — where the leftovers sit

Agreed order stands: boundaries → OpenAPI → HN1/HN3/HN4/HN5 → hall-twin
→ AI 2/3 → team/companies → market last, with lock/auth staged behind
flags and design as a first-class surface. Against that order: every
engineering stage is built at base; what remains is (1) flip chain
(domain → provider setup → passkey ceremony → backfill → staged flag
flips, each live-verified), (2) team flip slice (endpoints + OpenAPI),
(3) shim deletions as callers move, (4) docs sync residue (§9 §12.4),
(5) R13b label + real-photography decision, (6) Shady's held decisions
(pricing, domain, D-HT3, visual/phone pass), (7) DF-87 at the very
end, (8) market last. Nothing half-done is unnamed after this audit:
each item above has a class, evidence, and a trigger/owner.

## NOT done by this audit

No code changed, nothing pushed, suite not re-run, live site not
written to, GitHub not queried after the 429, flags not flipped,
backfill not executed, no visual verdict issued, no bug claimed beyond
the quoted stale-doc observations.
