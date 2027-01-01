# Changelog

All notable product releases, newest first. Versioning rules, the
historical numbering gap, and the separate API/MCP/migration numbers
are defined in `docs/versioning.md`. Historical entries below keep
their original labels; no tags or releases are invented for them.

## Unreleased — WorldClass39 lane C guest/invitations (2027-01-01)

- Sealed invitation fits the phone: baseline 390x844 tap pill
  below fold in 14/16 sample cells (wedding EN bottom 1036);
  compacted sealed objects/heroes, deleted rambling sealed
  line (+ orphan dict key both languages), reply before
  countdown/calendar, guest addressed by name instead of a
  second hero. Tap pill now starts inside the first screen
  in every cell; names/date fully visible.
- Reply/confirm never buried: private reply bar and confirm
  bar are fixed safe-area bars (were sticky-after-content,
  invisible until scrolled to); general link gains the same
  always-visible reply bar. Confirm primary 16px.
- Teddy no longer covers the invitation: sample guest view
  is a formal surface like /invite (mascot hidden there).
- Copy truth: door line no longer claims "entry card ready /
  you're in" before the guest confirms (future tense EN/AR);
  Arabic decline address plural like the rest of the voice.
- Sample walk 44px Next/Restart/start, disabled Next names
  the seal tap; empty programme time cell deleted; change
  step real heading + meal badge parity + disabled reason;
  ticket date/time one line; guest hints >=14px.
- Evidence: fail-first 17/17 red then green; sibling sweep
  108 files/1,222 tests green (7 stale pins moved stronger);
  tsc clean; clean build; bundle zero raise (invite
  185.7/190, sample 134.2/150, pricing 124.7/125 untouched).
  Push/CI literal/live/Shady phone = coordinator, NOT done.
  FIX, not PASS.

## Unreleased — CI549 root fix (2027-01-01)

- CI #549 failed both attempts on 9 source pins WorldClass39
  changed intentionally but never swept: resend method words
  (dead key live again), 48px hall field/save, dict password
  hints, sample header before preview, compact gallery lede.
  Pins moved stronger/equal, never weakened; one comment
  reworded so the opacity pin stays exact.
- Motion: removing the product-hiding reveal orphaned the
  component + dependency — both deleted; own Reveal (visible
  by default) is the one motion system, zero animation deps.
- Evidence: 9/9 reproduced then green; sibling sweep 80
  files/872 tests green; tsc clean; clean build; bundle zero
  raise (pricing 124.7/125). CI literal + live pending parent
  read. FIX, not PASS.

## Unreleased — WorldClass39 mobile-first self-rejection (2027-01-01)

- Shady's phone verdict (garbage/failed) treated as binding
  rejection; reproduced at 390px before fixing. Landing/
  templates/sample first screens now show product, not words
  or blank reveal; header brand visible, no 3-row wrap.
- Organizer: needs-you expands in place, Enter submits team
  forms, 44px/16px guest fields, honest PIN/link/resend/
  seat-cap states, no raw internal codes.
- Hall/door: no invented stage/entrance labels, photo compare
  uncropped with thumb targets, builder dead ends named,
  door refusals return to express lane except unknown code,
  offline reasons plain EN/AR, 3D seat sheet never holds a
  taken seat. Guest/invitation lane execution-blocked by a
  fresh notice — named NOT-done, not claimed.
- Libraries: dnd-kit stays where adopted; the Motion reveal
  hiding product was removed and, orphaned, Motion itself
  deleted (CI549 root fix); no new library.
  Deferred gates untouched. FIX, not PASS.

## Unreleased — rebuild round (shape, adaptivity, mascot, wording)

- Rebuild38 frontend/usage rebuild (2026-12-31): public IA
  simplified with mobile nav row, studio one next step with
  publish bar, organizer Today + one guest list, invitation
  CTA in world colour, door portrait camera, tokens/journey
  measurement harness; dead RoomDoors/SendQueue deleted;
  CI542 whoKey pins strengthened; table
  zoom is a real button (axe label-in-name fixed, 17/17).
  Deferred gates untouched. FIX pending Shady eyes/phone.
- Rebuild38 CI547 fix (2026-12-31): guest CTA colour
  normalisation accepts undefined/null/non-string stored-theme
  values safely (partial/hostile themes still clear AA, hostile
  tests pinned); journey-measure and lane-e state-screen scripts
  classified in the test inventory with honest manual-local
  partial entries, so the evidence/plan gate passes at its root.
  FIX pending Shady eyes/phone.
- Rebuild38 CI fix (2026-12-31): landing step numeral on the
  chrome-ink token (no opacity-as-text); guest CTA colour
  normalises host-typed values (trim/short-hex/alpha/junk) with
  AA proof; stale landing/dashboard/studio/night/seat-map pins
  moved to the shipped copy and semantics, stronger not weaker;
  lane-E evidence truth (screenshots local-only, regenerate via
  script). FIX pending Shady eyes/phone.

- Efficiency37 complete-product round (2026-12-31): sample opens
  on the invitation itself; three wedding worlds visible in the
  catalogue with named starts; prefixed /{en,ar}/studio|home|
  events/new redirect instead of 404; docs server-rendered index;
  help signed-out previews first; invitation art kill list (no
  lime inside art, names larger, world-accent reply verb); 2D hall
  as furniture with chair shapes + redundant seat-state encoding,
  no clipped table labels, zoom/pan/fit; 3D authored hall (walls,
  stage arch/drape, string lights, velvet chairs), Enter/Whole
  hall/My table viewpoints, tap-seat confirmation sheet; builder
  shape presets, photo-read uncertainty in plain words, placement
  gate refusing clipping layouts; organizer one waiting-approval
  predicate matching the server, counter units, destructive
  two-tap actions; one-row public header; motion-libraries
  evaluation recorded (docs/motion-libraries-evaluation.md) —
  nothing installed wholesale. Deferred gates untouched.
  FIX-closer pending Shady eyes/phone; no PASS claimed.

- Coherence36 coherence round (2026-12-31): one template
  catalogue and one world depiction feed landing, gallery,
  solutions, Egypt pages, samples, studio summary/preview and
  the wedding picker — the same world everywhere, with parity
  tests (picker = summary = preview = published). Sample
  routes are indexed public paths (the wedding sample no
  longer 404s); one public header/footer; professional
  samples depict the published masthead. Untouched
  non-wedding occasions wear their own occasion world
  (designId null; a picked look writes pattern identity
  only; already-published non-wedding events no longer wear
  a wedding palette). Guest chapters complete (gifts render,
  details order/hidden/map honoured, tap-to-edit parity for
  details/gifts), one masthead, real entry-card grammar in
  samples, unified states. One primitive grammar (tokens,
  44px controls, 48px/16px fields, disabled state) with the
  DESIGN.md contract. Teddy pill stacks in the disc column
  on phones; landing proof chip no longer covers the card;
  birthday numeral no longer clips. Deferred gates
  untouched. FIX-closer pending Shady eyes/phone.

- Invite35 invitation worlds (2026-12-30): wedding Linen
  Letter / Night of the Kosha / Dusk Bank (+ Winter Arch
  edition), engagement Rose Garden, birthday Party Poster,
  graduation Violet Academic — each its own material, type
  voice and opening ritual; platform chrome grammar governs
  everything that does something (sticky RSVP bar, entry
  ticket, states, ask, general-link reply form). Self-hosted
  OFL WOFF2 fonts (19, deduplicated flat) are checked in as
  base64 text in `src/lib/fonts/` and materialised into
  `public/fonts/` by `scripts/write-invite-fonts.ts`
  (prebuild/predev/pretest) — the OG-image precedent.
- Invite35 Lane C system/data/copy/studio (2026-12-30):
  silent drops closed — host-typed story,
  families, dress, doors, parking, children and gifts (words +
  https links) now reach every occasion renderer through the
  ceremony feed (`occasionRichFromFeed` carries them; gifts
  joined the feed, film on or off, `showInCeremony` privacy
  unchanged). Copy voice per AUDIT §5: traditional defaults
  replaced EN+AR, chapters named افتحوا الليلة / إحنا /
  الليلة ماشية إزاي / مكانكم / قولولنا جايين؟ with EN mirrors
  (`chapterOpen/Us/Flow/Place/Reply`), wedding worlds labelled
  The Linen Letter رسالة الكتّان / Night of the Kosha
  ليلة الكوشة / The Dusk Bank ضفّة المغرب over unchanged
  designIds (arch-ivory/garden-dusk/quiet-line; winter-arch
  stays the seasonal edition). Studio preview follows the
  viewer's dark derivation like the guest page; template/
  occasion switch preserves host content (pinned). No
  per-template version field exists — sent invitations keep
  their stored designId; restyling art under the same id
  would reach them (honest limit, see DESIGN.md).

- Identity34 one-identity deepening (2026-12-30): navigation
  grammar everywhere (named landmarks, 44px breadcrumbs that
  shorten to the parent on phones, spine menus with keyboard +
  aria-current, public worlds nav reachable on phones, footer
  current-page marking wired at its callers, 280ms route settle
  with focus move, PageIntro/state grammar); invitations speak
  the one identity (lime action on every occasion — repaint
  owned by globals `.night-cta-gold`, gold seal-only; names/
  date/place/countdown/reply before hero photo; working-step
  headings in the one sans voice; Arabic zero-tracking with
  line-height air); surfaces unified (bold display scale
  everywhere, one page-title class, `.btn-primary` alias,
  opacity-as-ink replaced by chrome tokens, shaped loading
  skeletons for recover/open/guest-view). Deferred gates
  untouched. FIX-closer pending Shady eyes/phone.

- Identity33 whole-platform identity (2026-12-30): one
  celebration system on every page — cloud/sky light and deep-
  night dark, vivid pill primary, Montserrat/Cairo display+UI,
  one public/organizer/guest/door chrome, named back, states,
  loading/error/docs/OG/favicon in the same identity; occasion
  accent and ritual vary inside the system only. Content
  hierarchy/tone researched (NN/g, GOV.UK, Carbon) and applied
  per journey. FIX-closer pending Shady eyes/phone.

- Design32 celebration round (2026-12-30): bold immersive
  public scene in light/dark with floating product surfaces,
  larger invitation names/seal, named BackLink navigation and
  44px targets across organizer/studio. Landing hall copy makes
  no photo/Vision claim. FIX-closer pending Shady eyes/phone.

- CI #530 fix (2026-12-30): pg-race bounded docker-pull retry
  landed and passed; the door-picker silent-failure tests no
  longer race the lazy picker chunk with a fixed flush — they
  wait for the settled failure/list text (stronger, load-
  independent). No product behaviour changed.

- Detail30 annoyance round (2026-12-30): guest music no longer
  autoplays on the envelope tap (explicit play pill, EN/AR),
  inline field errors with focus + 16px fields + autocomplete,
  account-first HostGate, one PublicHeader, whole-card persona
  doors, content-shaped loading routes (pricing/studio/prepared/
  integrations/door/invite), seat-hold countdown announced,
  transition tokens with reduced-motion collapse, one
  `StateNotice`/`field-error` grammar; status docs stop pinning a
  copied head — current head lives on the project board +
  final-head CI + `/api/health`; `docs/workflow.md` added with the
  annoyance checklist. FIX-closer, not PASS.
- Design29 frontend/UI-UX round (2026-12-30): spatial night-scene
  hero with real product surfaces, organizer/studio bento + unified
  verdict/state grammar, guest/hall/door framed states; docs truth
  refreshed to REC-7 live snapshot; export excluded categories named.
- REC-7C beta readiness + docs truth (2026-12-29; landed live in
  the REC-7 union): STATUS/README/
  ARCHITECTURE/production-readiness reconciled from the stale
  2026-12-25 head `1911fa5`, STATUS OpenAPI
  `2.0.0` corrected to contract `2.1.0`, migrations verified
  `000`–`055` from disk; new `docs/beta-readiness.md` ranks
  remaining blockers launch-essential vs deferrable with
  owner/unblocker/proof (human/operator/Shady items named, not
  faked). Backup drill re-run scratch PASS (58 tables, 1,137
  rows, restore+verify 1,560 ms; pg-mem verified, not a PG
  RTO); Neon restore undrilled, axe not a CI gate, night-300
  unrecorded, webhook key unverified, R2 no live round-trip,
  token HIGH open, pricing deferred/lock OFF. Fail-first pin
  `tests/recovery7c-docs-truth.test.ts`. FIX-closer, not PASS.

- REC-6 union (2026-12-28, lanes A–E on base `da2fd4d`): guest-token
  HIGH stays open with the counts-only `--check` operator gate (A);
  door PIN salted scrypt with legacy upgrade-on-verify and team
  bound-email unverified visibility (B); migration 055 tombstone
  indexes, event-scoped guest undo, batched account export (C);
  whitespace-only `WEBHOOK_MASTER_KEY` fails closed, walk-in audit
  carries guest id not name, pending `ci.yml` diff named in
  `docs/ci-workflow-pending.md` — axe manual-local 17/17, not a CI
  gate (D); bundle/load honesty with /studio + /events/[id] gated
  at zero raise (E). Union cross-lane silent failures fixed
  fail-first: guest change-seat/meal offline tap now surfaces the
  shared notice EN/AR; finished-event door history shows an error
  state with retry instead of an empty list; sample-guest count no
  longer masks a DB error as 0 (only the pre-020 missing column
  reads 0); README/ARCHITECTURE/DEPLOYMENT/SECURITY ci.yml/axe and
  webhook claims aligned with `docs/ci-workflow-pending.md`.

- REC-6C database (2026-12-28): migration 055 indexes the
  tombstone tables by event (`deleted_guests`,
  `deleted_event_invites`); guest undo no longer loads every
  tenant's tombstone snapshots — the lookup is event-scoped
  (both callers pass the event they already proved access to).
  Account export batches its child tables: one statement per
  table for all owned events (plus venues/halls), flat query
  count instead of ~15 per event. Backup drill re-measured
  locally (58 tables, 1,137 rows, restore+verify 3,918 ms);
  Neon instant-restore remains undrilled, staging PG proof owed.

- REC-6E performance/bundle/load honesty + accessibility
  (2026-12-28): k6 night-300 is named a manual scenario with no
  CI job and no current recorded run (not "the load proof", not
  300 concurrent); perf-budget doc names the real CI `build` job;
  /studio (327 kB) and /events/[id] (393 kB) first-load JS are
  now bundle-budget gated (existing budgets unchanged, zero
  raise; sample margin thin at 1.0 kB). Axe gate extended to the
  real door runtime (minted credential link, gate-page scan
  refused) and the real organizer room (owning-account session,
  private-gate scan refused), EN+AR 390px; organizer fact line
  singular fixed EN/AR ("1 person hasn't replied"). Axe remains
  manual-local, not a CI gate; opening-storm/real-event load
  proof remains unproven.

- REC-5 AI + automation (2026-12-28): agent propose idempotency
  replays under concurrency instead of conflicting, and crash-stuck
  durable tasks recover instead of sitting undecidable; automation
  decide/cancel/create are compare-and-swap, poison runs/occasions
  are isolated with backoff/dead-letter, approval expiry
  materialises, inbox counts are true; organize-guests no longer
  sends pasted guest lines to a model (honest unavailable until the
  owner decision), provider errors never echo prompt data, budget
  guard fails closed for sheddable classes, create prompts strip
  name-shaped inputs; MCP/model-execution gates probed OFF with
  prototype/credential-spelling validator holes closed and
  disabled routes answering 404-like-absent; the teddy companion
  appears on localized public pages and the reminder composer shows
  the exact WhatsApp text before the host sends it by hand. Model
  execution and MCP exposure remain OFF; nothing auto-sends.

- REC-4A door scan / wrong-hall guidance (2026-12-28): the three
  separated-hall refusals (wrong hall / no hall assigned / door
  device has not chosen its lane) now reach the scan client as
  three distinct guidances instead of one collapsed "other hall"
  notice; wrong-hall names the correct hall (EN/AR), an
  already-entered guest re-scanned at the wrong gate shows their
  original entry time (anti-passback, no name/seat leak), the
  first-entry race loser returns real table/seat labels like every
  other duplicate path, and typed-code variants canonicalise to
  one form for dedup/POST/queue. OpenAPI contract 2.1.0 (additive
  `hallDecision`/`enteredAt` on WRONG_HALL refusals).

- REC-4B/C/D door operations (2026-12-28): manual and QR
  check-in refuse a DECLINED guest on seatless events too;
  walk-in host decisions no longer read as failure; waitlist
  joins refuse declined/arrived/seated guests; the offline
  outbox isolates a poison entry or one event's refusal from
  other entries/events, times out a hung drain, and never
  deletes on a malformed ack; verified door reads earn the
  300/min door tier under venue NAT; OpenAPI documents the
  door PIN as header-only, never a query parameter.

- REC-3 hall twin + seating (2026-12-28): photo-to-hall counts
  honest (mixed/row/head-table/dance-floor/zone placement named,
  never silently dropped or miscounted), preview = apply incl.
  rows, corrupt layout/theme fall back safely; hold/confirm judge
  expiry at execution, party size never shrinks under booked
  seats, keep-apart eligibility re-proved in transaction; swap
  keeps each guest's meal, assign never demotes VIP or leaves a
  seated guest waitlisted, rule contradictions refused, separated
  hall obeyed by suggestions; archived halls refuse edits until
  restored, 3D free-seat readout labelled, 44px hall targets;
  same-seat/expiry/tenant/swap races proven on real PostgreSQL
  (CI wiring for the new file still owed — workflow permission).
  Hall Twin stays stylized-faithful. FIX-closer, not PASS.

- REC-2 organizer/guest (2026-12-28): RSVP instant default now
  true on the shared link (approval only when the organizer opts
  in; declines never queue; waiting entry code redacted
  server-side; dial reachable without seating); closed shared
  link no longer shareable, Excel import flags duplicates like
  paste, guest remove/undo honest on failure; numbers deadline
  validated against the event instant and shifted on re-date;
  classic creation idempotent; register keeps the reset code if
  session creation fails; team members identifiable to
  owner/admin only, stale actor power re-proved in transaction;
  create-flow axe contrast/name fixes. FIX-closer, not PASS.

- REC-1 P1-F door one job (2026-12-28): door surface
  decluttered to one gold action and a verdict hero, picker
  lazy-loaded; door first-load bundle 148.8 to 144.4 kB gzip,
  budget unchanged. FIX-closer, not PASS.

- REC-1 P1-E hall calm (2026-12-28): hall surfaces calmed,
  capacity stated plainly, map first, touch targets 44px.
  FIX-closer, not PASS.

- REC-1 P1-D organizer rooms (2026-12-28): organizer rooms
  decluttered to one gold action with a plain verdict first.
  FIX-closer, not PASS.

- REC-1 P1-C guest worlds (2026-12-28): guest invitation
  contrast raised, label-in-name fixed, ghost copy grepped
  out of guest surfaces. FIX-closer, not PASS.

- REC-1 P1-B studio parity + occlusion (2026-12-28): studio
  phone pill stacks in the teddy column with bottom safe-area
  (neither teddy nor pill removed), floating guest-test pill
  appears only after preview scrolls off, sealed preview +
  names + date inside the 390 fold EN/AR; preview=published
  feed parity pinned across occasions/designs/looks/langs.
  Bundle zero raise, axe manual-local 0. FIX-closer, not PASS.

- REC-1 P1-A landing truth + fold (2026-12-28): landing
  title/meta/OG/share now carry the H1 organizer-core promise
  EN/AR («ليلة واحدة، من الدعوة لحد الباب»); hero sub-line
  emotion-first, feature list deleted; fold ceilings (one gold
  CTA, one H1, two persona entrances) pinned by
  `tests/recovery1a-landing-truth.test.ts`. Bundle zero raise;
  axe manual-local 0 violations EN/AR 390. FIX-closer, not PASS.

- REC-0 Phase 0 state + docs truth (2026-12-28, Product Recovery
  mandate). Verified: remote `main` = live = `1911fa57fe84`;
  push CI run 51802393817 literal success, CodeQL success;
  scheduled screens run 52090184075 (2026-12-27) literal FAILURE
  at the seed step (no `GUEST_TOKEN_PEPPER` in the job env, demo
  seeding fails closed since migration 052 — reproduced locally,
  seed passes with a scratch pepper; workflow fix staged with the
  axe step, blocked on workflow-push permission, not claimed).
  Docs reconciled against code: README migration range
  000–049 → 000–054 (next free 055), ARCHITECTURE backup tables
  54 → 58, finishing-accumulation entries below corrected from
  "local, NOT pushed" to pushed truth, new authoritative
  `docs/STATUS.md` (status + open items, detail linked, history
  kept). No behaviour, pricing, lock, flag or migration change.
  Verdict FIX-closer, not PASS: Shady eyes/phone and human proof
  lines remain open.

- Finishing accumulation (2026-12-25; written as a local
  package, then PUSHED the same day as `1911fa57fe84` — CI run
  51802393817 literal success, CodeQL success, live health
  reporting the same commit; corrected REC-0 2026-12-28, the
  original local-package wording is superseded). Includes Design47 backend residuals +
  TableResizeHandle lazy cut (below), studio draft
  idempotency implemented (migration 054, account-scoped
  hash only, retry replays same occasion, OpenAPI
  regenerated with studioOperationId), public/organizer/
  account/admin design fixes, guest worlds/hall/door
  fixes (WeddingCeremonyDetails rides), silent-failure
  sweep (48 files) + halls projection, Final-A leftovers
  (photo actions, gold create/editor, sealed chrome,
  11px floor, sealed focus, figma pin, ratchet extracts,
  unwired .motion-icon-swap deleted R14), Final-B docs
  truth (11 files, migrations 000-054 next free 055).
  Axe stays manual-local: local ci.yml axe step unpushed
  and excluded from the push, not a CI gate. Pricing
  deferred/test amounts, lock OFF, no payment taken;
  save-as-template, displayed pricing, teddy pill and
  demo door PIN untouched (Shady decisions / deferred).
  Gate 10/10 RED until human/operator/Shady proof lines
  close; nothing here claims live until push + final-head
  CI literal + live EN/AR verification.
- Design47 backend residuals + resize-handle lazy cut
  (2026-12-25, local package, NOT pushed; one push card
  when Shady confirms present, no deletion card).
  Design46 truth: pushed 8a26f3e, CI #515 literal
  Success (11:40:41Z-11:46:09Z, all jobs success,
  screens skipped), CodeQL #310 Success, live health
  commit 8a26f3e with db true, /ar + /en 200
  text-verified (not mobile visual). Backend lane A
  residuals: deadline sweep decline disposition and
  bulk decline-all settle in chunked batched UPDATEs
  (seat-pick-batch.ts, shared with the clash tracker
  extracted from seat-pick-bulk) instead of 3 queries
  per request, decided_at still per-row in pending
  order, host-decided rows in the race window skipped
  never rewritten; approve-clean sweep judges from one
  flag batch + one guest-status read with the clash
  tracker preserving sequential keep-apart outcomes;
  SELECT * closed on phone-resend candidate scan
  (id/name/phone, full row once for the unique winner),
  suggestSeating unseated scan, and single seat-pick
  decide (tenant-scoped writes). Bundle lane C: editor-
  only TableResizeHandle is a next/dynamic ssr:false
  chunk instead of riding every SeatMap first load
  (guest hall step, sample seat step, previews);
  same component, props and render gate, no loading
  shell. Lane B spec (studio draft idempotency
  migration 054, token HIGH operator runbook, email
  fail-closed state) was implemented in the finishing
  accumulation above; token HIGH closure and email sender
  remain operator/Shady-gated, not claimed done.
  Save-as-template and displayed pricing amounts remain
  Shady decisions queued; prices/lock untouched, no
  auto-send.
- Design46 backend + GuestManager + labels batch
  (2026-12-25, pushed 8a26f3e - see Design47 above).
  Design45 truth: pushed 4718846, CI literal Success
  (~7 min, run 51704095196) incl. build/bundle-budget
  step — invite first-load fix proven on CI itself, zero
  budget raise; CodeQL Success at same head; live EN/AR
  text-verified (not mobile visual). Backend lane A:
  approvals GET filters pending general guests in SQL
  (listPendingGeneralGuests) instead of loading every
  guest/booking/check-in and filtering in memory (empty
  queue = one query, same shape/order/viewer hiding);
  decideBulk seat-pick 8 requests 16 rule queries + 8
  hall loads → 2 + 1 with a conflict tracker preserving
  sequential keep-apart semantics exactly; SELECT *
  closed at 11 auth/access sites (password_hash /
  reset_code_hash no longer loaded on every session
  check, code_hash stays in the WHERE lookup only);
  health/auth-status rate limits already existed
  (120/min, 600/min) and are now characterised by test
  (request 601 = 429), not reimplemented. GuestManager:
  skipped import rows return to the review list with
  their reason translated in place and full data (empty-
  name unsent rows survive too; all-skipped keeps paste +
  rows, partial consumes paste and the review list is the
  draft); server idempotency per submitted payload
  (operationId, hash-only guests.import_operation_key +
  unique index, migration 053; replay returns the
  original guests with no creation or capacity use,
  same id with different rows / removed / edited guest =
  409 with draft kept, concurrent double-submit = one
  set, other tenant = 403 and never sees a replay;
  named limits: replay across a different credential is
  a different scope, no operationId keeps legacy opt-in
  behaviour). Labels/tokens: every guest label 12px
  with words + units (never colour-only, Arabic no
  letter-spacing), raw-gold small text ~2.25:1 on light
  halls fixed to a measured ≥4.5:1 label ink per hall
  light/dark with gold demoted to a hairline, 28
  Atmosphere values that were the token itself now derive
  from OCCASION_WORLDS (one palette truth, colours proven
  identical, zero recolour). Save-as-template and
  displayed pricing amounts remain Shady decisions
  queued; prices/lock untouched, no auto-send.
- Design45 bundle + R1 honesty batch (2026-12-25, pushed
  4718846; CI literal Success, see Design46 above). Design44 truth: pushed
  1e3de6b, CI #513 literal Failure — bundle budget only
  (/invite/[token] first-load over 190 gzip kB), every
  other job success, CodeQL #308 Success, live EN/AR
  text-verified (not mobile visual). Root cause was not
  the OG artwork (scripts-only imports): InviteFlow
  statically imported venue-layout, dragging the
  layout-generation barrel (builder/geometry/validation,
  ~77 kB source) into every guest's first load. Fix by
  deletion/lazy, zero budget raise: table derivation moved
  into the already-lazy HallStep, venue-layout imports
  leaf modules instead of the barrel, WeddingDesignPicker
  dynamic in SamplePreview. Measured isolated build:
  /invite/[token] 195.2→182.6 gzip kB (budget 190),
  /door 148.5→148.1 (150), /templates/sample/[key]
  149.7→149.0 (150), / 129.2 (145), /pricing 111.8
  (125); thin margins on door/sample named, next client
  addition there needs its own lazy cut. R1 silent-failure
  lanes: door-picker malformed 200 named failure + retry
  (never reads empty, sign-in screen never beside a load
  failure), social sign-in provider load/start failures
  named (https-only start URLs, honest empty stays
  hidden), ProfileEditor save success only on the real
  profile shape (draft stays dirty on malformed),
  DoorCredentialPanel revoke/PIN success only on matching
  shapes (link/PIN retained for retry, in-flight guard
  against double rotation), ApprovalQueue decide/bulk
  outcomes parsed against real API shapes (malformed never
  clears queue/selection/reason), GuestManager save/tidy
  shape-guarded (malformed 200 never reads saved/done,
  paste + review draft preserved, saved:0 named with
  skipped reasons, counts from server guests, tidy done
  only when a suggestion lands). Dict +7 key pairs EN/AR
  parity, additions only. Save-as-template and displayed
  pricing amounts remain Shady decisions queued;
  prices/lock untouched, no auto-send.
- Design44 transformation batch (2026-12-24, pushed
  1e3de6b; CI #513 bundle-budget Failure, fixed in
  Design45 above). Design43 truth: pushed 9f013a8,
  StudioWelcome deleted final head fb32be1, CI #512 literal
  Success at final head (18:34:50Z→18:47:42Z incl. queue;
  intermediate CI #511 not the verdict), live EN/AR
  text-verified (not mobile visual). Settings wedding
  preview tap parity (film-off preview = published, seal
  opens as guests, families + invitation words are 44px
  preview-only tap targets, guest branch untouched);
  graduation looks two-honest (grid sized to the real count,
  distinct folio motif per look, no invented third);
  per-occasion OG cards from one pure builder (wedding gold
  arch/seal, engagement plum ribbon, birthday teal candles,
  graduation navy folio, shapes only — no text, so no guest
  or event name can ride the image; PNG bytes live as text
  in og-occasion-b64.ts and materialise at prebuild/pretest
  like og-seal, binaries never travel the snapshot push);
  crawler card language deterministic from the organizer's
  own event-name script, date pinned Africa/Cairo, cookie
  out of generateMetadata; public-link EntryCard honest
  waiting-for-approval state (seat/meal/code/QR hidden until
  accepted, QR only when door enabled with a real code,
  confirmation-only no QR ghost); StudioClient passes the
  draft occasion to the share-card preview so the editor
  preview is the occasion's own card. R1 silent-failure
  sweep: HallOneTap conflict check failure named before
  create with retry (unknown never reads as no-conflict,
  created needs a real id), ClaimLegacyEvent network
  failure no longer blamed on the link and success needs
  claimed:true, copy buttons CateringFreeze/NightReport/
  ProducerCards honest via one shared copyTextHonestly
  (CopyButton reuses it, duplicate deleted), ApprovalQueue
  malformed 200 named failure with retry and known list +
  count retained (no fake zero), AnalyticsLoader failure
  retry in place instead of a dead end. Hall-photo vision
  route sheds on the shared AI budget guard (429 R-QUOTA
  before any provider call). WeddingCeremony 603→588 and
  WeddingFilmSection 605→561 by extraction (details +
  film-countdown siblings, exports re-exported, no cap
  raised, behaviour identical). Save-as-template and
  displayed pricing amounts remain Shady decisions queued;
  prices/lock untouched, no auto-send.
- Design43 transformation batch (2026-12-24, local package,
  NOT pushed; push card then StudioWelcome delete card,
  intermediate CI red expected from absence pins, final head
  is the verdict). Design42 truth: pushed 81562dd,
  TemplatesSection deleted 4faffe7, HomeBusinessNav deleted
  final head 4bd9830, CI #510 literal Success at final head
  (17:44:48Z→17:55:48Z, queued then green; CodeQL #305
  Success), live EN/AR text-verified (not mobile visual).
  StudioWelcome deleted whole (steps are the journey, no
  re-asked question); Look step per-world catalogues
  (engagement ribbon / birthday candles / graduation folio
  patterns, wedding arch catalogue wedding-only, sets
  pairwise distinct, preview = published); wedding preview
  tap-parts parity (sealed opens as guests, opened parts
  edit); private-link share card honest (name not on card,
  organizer sends each link, one sharePreview builder for
  private OG too); ConfirmStep in-world framing + one
  world-colour publish action (gold wedding only, private
  label never promises a link, account asked only at
  save/publish; extracted StudioConfirm, StudioClient
  631→582 no cap raised); ticket Directions only for a real
  host place (hidden location/sample hall = no button, no
  ghost) + screenshot-keep guidance instead of a second
  save-image renderer (named why); GuestAsk copy honesty
  (success only after real copy, refusal named, draft
  selectable, retry) and StatsSection freshness decays
  honestly with age (zero extra fetches). Save-as-template
  and displayed pricing amounts remain Shady decisions
  queued; prices/lock untouched, no auto-send.
- Design42 transformation batch (2026-12-24, local package,
  NOT pushed; push card then TemplatesSection + HomeBusinessNav
  delete cards in one sequence, intermediate CI red expected
  from the TemplatesSection absence pin, final head is the
  verdict): S5 hall surface — one status row with facts+units,
  tap opens map-first surface, five seating tools as one-open
  hairline rows (serif cards and repeated gold Applies
  deleted), seating ops ≤2 taps from Home, #vip/#swap/
  #place-hall deep links land open, confirmation-only no hall
  ghost; account /home one template — Today verdict + one gold
  → Needs-you max 3 + overflow → occasions → asset rows
  (calendar/clients/team/repeat/templates/halls, business-only
  where true, legacy anchors kept) → one More; team button,
  business nav chips and organizer-band paragraph deleted,
  HomeBusinessNav orphaned and deleted in sequence. Studio
  Slice D remainder: one world picker of distinct closed
  objects (arch+initials seal / ribbon knot / candles on tier
  / folio rosette) serving welcome + occasion step, names/
  date/place survive switching; reply-as-guest test on the
  real guest renderer, sealed-first, records nothing;
  WhatsApp share-card preview built by the same sharePreview
  builder as the real OG metadata, date-only description
  because studio publish creates no venue, no send button,
  nothing sent for you; duplicated occasion grids merged.
  Invitation Slice C: scroll chapters + reply in-world from
  world-composition data (wedding arch-paper gold reply,
  engagement ribbon-thread rose, birthday poster-tier teal,
  graduation folio-section navy numbered programme), reply
  verbs per world, selected/submit filled with the world
  accent (gold wedding only), 44px+, declined success drawn
  check in world accent, no confetti, no preselected answer,
  RSVP logic untouched. TemplatesSection (zero production
  importers since Design40) deleted with honest test surgery —
  save-this-event-as-template, already unreachable, is absent
  unless a future card remounts it; library rename/delete/
  preview live on in HomeTemplates. Dead hall dict pair
  hallMomentStepInside/hallMomentFromSeatSub deleted EN/AR.
  S6 feedback at point of action: Saved is a fixed pill above
  the room bar, failure notice sticky in-room; Needs-you
  #vip row reopens a manually closed hall surface. Pricing
  amounts/lock untouched; no automatic sending.
- Design41 transformation batch (2026-12-24, pushed `c7d22c9`,
  AccessRequests remote deletion final head `e04ecd0`,
  CI #507 literal Success 7m35s + CodeQL #302 Success;
  intermediate head red expected and named, not the verdict):
  organizer Guests room one verdict + facts once
  with units, queue chips only for non-empty buckets plus the
  access-requests chip (the AccessRequests card merged into
  chip + in-row badge and deleted locally — remote deletion
  lands in the same push sequence, intermediate CI red
  expected, final head is the verdict; noAccessRequests dict
  pair deleted with it), SendQueue a quiet row (empty = one
  line), ApprovalQueue absent when idle-empty, meals+freeze
  one block with errors outside the fold. Night room readiness
  verdict («جاهزين لفتح الباب.») + facts line with units +
  one gold Open-door verb + door credential in reach + one
  checklist disclosure (door explainer folded inside it) +
  one More; credential gold demoted, one gold per room;
  confirmation-only still has no Night room. Studio preview
  is touchable: tap a part to edit it (engagement/birthday/
  graduation), wedding seal-tap opens for real, publish verb
  "Publish & get my link / انشرها وخد الرابط بتاعك".
  Hall arrival chapter (Slice E), five beats 2D-first:
  arrival (hall name, city, «Your table is waiting /
  طاولتك مستنياك», ◆ readout in words, facts in DOM at
  first paint) → two arch doors part in 600ms, Skip visible,
  reduced-motion/embedded previews land on the final frame →
  2D twin reveal under a warm night veil, stage/entrance
  anchors labelled → guest table lit with entrance path,
  readout in words never colour-only, 3D one quiet verb
  (big outlined 3D button + hero 3D button deleted) →
  ticket in-world: arch top, gold hairline inset, perforated
  stub above the door section, QR+code only in QR door mode,
  name-list quiet line, confirmation-only no perforation,
  all ticket actions 44px. HallStep picking leads with the
  map, venue photo below it, sticky confirm bar with ◆
  readout. Five stale test pins repointed to the new truth
  (system-coherence-door-map, m7-fix-seatless-copy,
  comprehension-event-nav nightVisible gate, photo-readability
  21/9 strip below the map, shape-s8 sections 20→19),
  assertions strengthened not weakened. Dict: +5 keys EN/AR
  parity (studioPreviewTapHint/OpenHint/studioPublish,
  hallArrivalStepInside/hallArrivalTableWaiting),
  −noAccessRequests both. Proof: targeted lanes green
  (S2 10/10, S4 85, Studio 72/72, hall 13/13 RED→GREEN +
  neighbours 65/65), tsc clean, full suite 4 shards
  6,553 passed / 0 failed / 5 pending (shard1 exit 1 =
  named bundle-budget unhandled, JSON success; shard4 rerun
  exit 0 after the shape-s8 pin). Pricing amounts/lock
  untouched; no automatic sending; guest copy exposes no
  internal state.
- Design40 transformation batch (2026-12-24, pushed `18be08b`,
  CI #504 literal Success; NeedsYou remote deletion `85453e6`,
  CI #505 literal Success at final head): public face
  reframe — "One night, from the
  invitation to the door" / «ليلة واحدة، من الدعوة لحد
  الباب», organizer/company/venue power above the fold, a
  two-face sample artefact (as guest | as organizer, switch
  measured above the 390x844 fold EN+AR, gold-hue pixels
  5.5%/5.7% of first screen), one gold CTA whose words and
  destination follow the face, how-it-works/mascot-figure/
  sample-badge/duplicate demo links deleted, theme toggle to
  footer, persona doors equal weight with the organizer reuse
  line. Organizer rooms S1+S3: Home one verdict line + facts
  once with units + one Needs-you list (max 3 + overflow,
  counts never repeated) + status rows + actionable numeric
  badge + one More disclosure (legacy hashes auto-open);
  Invitation share-first (preview capped, sticky gold Share,
  persona-true link mode with one quiet switch, editor in
  More, TemplatesSection unmounted, parallel guests links
  deleted); dead NeedsYou.tsx deleted (zero production
  importers — remote deletion executed `85453e6`, CI #505
  literal Success at final head).
  Invitation worlds: composition contract as data
  (world-composition.ts) driving opening motion, four real
  closed objects — wedding sealed arch (still seal, layered
  arch line-art no-photo), engagement ribbon that slides,
  birthday candles lighting on a tier (Arabic name in Cairo
  Bold), graduation folio/rosette — accentText is each
  world's own accent (gold only in wedding), per-world tap
  verbs EN/AR, petals/ken-burns/pulse/flicker/confetti-bg
  deleted, names clamp+balance never break Arabic mid-word.
  Proof: tsc clean; full suite 4 shards 6,500 passed / 3
  failed named (Dashboard 279>265 ratchet x2 root-fixed by
  condensing composer to 261, no cap raised; ux-editor
  overflow-wrap pin updated to the §3.8 clamp/balance truth)
  then targeted 60/60 green incl. the 3; 5 pending. Pricing
  amounts/lock untouched (decision queued separately).
- Inventory40 (2026-12-24, pushed `c6f4104`, CI #503 literal
  Success 7m14s):
  template/home load honesty, phase polls, copy honesty,
  agent safety fixture. Template picker/section: list,
  preview and single-template failures are the EN/AR
  load-failed notice with in-place retry, known lists are
  retained on refresh failure, malformed 200 is a failure
  never an empty library, the rename button says Save name
  / احفظ الاسم, and the dead templatesLoadError key pair
  is deleted. Signed-in /home: session verify and the
  whole bundle load through a shape guard — a throw or
  malformed shape renders the shell with a load-failed
  alert and same-route retry instead of taking the page
  down or reading false-empty. Dashboard and separate-
  halls polls are phase-aware urgent (3 s live, stop 12 h
  after start, deleted event terminal) with stale honesty
  unchanged. The shared CopyButton only claims Copied
  after a real copy; refusal names the failure in place
  (copyFailed EN/AR) across its 19 call sites. Agent
  safety: a free mock fixture (synthetic data only, no
  keys/network/paid judge) runs 10 inspections S01-S10
  from our own rules — allowed tools, talked-into-access,
  destructive-unauthorized, injection via guest names /
  imported lists / invitation text, cross-tenant privacy,
  uncertainty, failure honesty, task adherence — with 5
  seeded defects each caught; it proved a real defect:
  approval binding now recomputes the hash from stored
  input in decide() and execute(), so a tampered task row
  can never execute under the human's original approval.
  No citable grade is claimed (independent paid judge is
  a separate decision); this is the proof gate before any
  MCP/WebMCP exposure. Proof: tsc clean, full suite
  4 shards 6,474 passed / 0 failed / 5 pending (first
  pass 6,472/2 — TemplatePicker 611>600 ratchet, root-
  fixed by condensing its stale header to truth, 580
  lines, no cap raised; shards 2+4 rerun clean).
- Inventory39 (2026-12-24, pushed `b6551ae`, CI #502 literal
  Success 6m34s, pg-race passed):
  silent-failure honesty + tenant/cost siblings, four lanes.
  The Invitation room now carries the dashboard stale line
  like Guests/Night, and a failed client-label save/clear is
  named in place (EN/AR) with draft and known label retained
  — a refresh throw after a confirmed save never un-saves
  it. Home templates: a failed or malformed reload keeps the
  known list and says so with retry instead of reading fresh
  or empty, and a preview failure is the load-failed notice,
  never the raw internal string. Design directions: only
  401/403 reads as sign-in; other load failures, malformed
  head/directions, and malformed save/apply answers are
  named failures (idempotency key kept for the replaying
  retry), a refresh failure keeps the known version and
  controls, and an ask failure no longer claims a save
  failed. Account data: preview load failure is a notice
  with retry (malformed preview rejected, known counts
  kept), and export/erasure/cancel network throws claim no
  download, recording, or cancellation. Locked hall map: a
  failed consequence preview never falls through to the
  direct confirmLocked save, a failed apply keeps the
  reviewed plan, and a failed undo is named with the offer
  kept. Tenant/cost siblings: door-rush free-seat, demo
  seat lookup, seat-pick table label and panel-context
  seat_count are bound to the event on both sides; the AI
  create prompt caps the venue list at 20 x 120 like
  templates; the door still-outside poll is phase-aware
  urgent (3 s live, stops 12 h after start). Proof: tsc
  clean, full suite 4 shards 651 files 6,432 passed /
  0 failed / 5 pending (first pass 6,431/1 — a stale
  silent-load-siblings fixture answered the design load
  with a malformed {}, now a well-formed head, assertions
  unchanged; shard2 rerun clean; shard1 exit 1 is the
  named bundle-budget unhandled class, JSON success).
  Gate 10/10 RED.
- Inventory38 (2026-12-24): pushed `f64ec93`, CI #501
  literal Success (6m43s). Accumulated batch, six lanes
  fail-first. Webhook delivery
  outcomes (finish/refuse) and their audit append now land
  in one transaction through the endpoint-mutation helper —
  the send never holds a transaction, and an audit failure
  rolls the finish back to the claimed sending row instead
  of a succeeded/dead-lettered delivery with no audit row.
  Booking confirm/assign/decline/unassign/swap reads and
  writes are bound to the event on both sides, so corrupt
  foreign rows leak no hall label, free no foreign seat and
  flip no foreign guest. Activation claim serialisation
  extracted verbatim to activation-claims.ts (activation.ts
  598→491, zero behaviour change, characterisation first).
  Organizer dashboard poll staleness is named honestly in
  every room with retry (a failed poll no longer reads
  "updated now" forever). Hall-photo delete (new-event and
  settings) checks the response — settings now sends event
  context + CSRF — so a refused delete no longer looks
  deleted; studio publish keeps the local draft until both
  film and design saves confirm, with a retry that re-saves
  only the failed half to the same event. Proof: tsc
  clean, full suite 4 shards 647 files 6,395 passed /
  0 failed / 5 pending (one stale source pin updated to
  the helper's new home, shard4 rerun clean; shard1 exit 1
  is the named bundle-budget unhandled class, JSON
  success). Gate 10/10 RED.
- Inventory37 (2026-12-24): pushed `62074b0`, CI #500
  literal Success (4m59s; pg-race passed, proving the
  CI #499 failure was a test-infrastructure step, not a
  code break).
  residual concurrency/tenant-scope round, four lanes
  fail-first. Webhook endpoint creation serialises on a
  tenant-scoped advisory lock inside its transaction, so
  concurrent creates cannot exceed the max-5 cap, and
  create/enable/rotate mutation plus audit append now land
  in one transaction through a single helper — no landed
  update without its audit row, no audit order inversion.
  Booking-change current-booking reads and booking-suggest
  seat joins (tables aggregate, takeFreeSeats, unseated
  NOT IN) are bound to the event on both sides: corrupt
  foreign rows inflate no free count and leak no label.
  Reminder unseated count requires the booking's seat to
  belong to the guest's event (legacy NULL-stamp same-event
  bookings still read seated), so a corrupt NULL-stamp
  booking into a foreign seat no longer silences the
  unseated reminder. Activation requests serialise on the
  event lock (parallel requests land one awaiting row) and
  payment-reference claims serialise on a reference-keyed
  advisory lock taken after the event lock, so one
  reference cannot be claimed for two events concurrently;
  stranger refusals stay generic. Proof: tsc clean,
  targeted new/changed tests 4 files 31/31, full suite
  4 shards 642 files 6,351 passed / 0 failed / 5 pending
  (shard1 exit 1 is the named bundle-budget unhandled
  class, JSON success). Gate 10/10 RED.
- Inventory36 (2026-12-24): pushed `af31c51`, CI #499
  literal Failure — only the pg-race job, at its
  "Start scratch Postgres 16 with verified TLS" step
  (exit 125, docker start; test/build/typecheck/lighthouse/
  openapi/backup/concurrency all Success, CodeQL Success).
  No Inventory36 file touches that step; rerun of the
  failed job or the next push's CI is the proof either way,
  not claimed green here. The round itself:
  concurrency/tenant-scope, five lanes fail-first.
  Webhook secret rotation and enable/disable are atomic
  single-column updates returning the landed row — whole-row
  write-back deleted, so concurrent rotations each land their
  own version, rotation cannot resurrect a disabled endpoint,
  and disable cannot un-rotate. Raw venueId is built-in only
  at create, change-venue, and profile-default: another
  organizer's custom venue id answers the same 404 as an
  unknown id and creates nothing. Guest-link revoke claims
  the next credential versions by atomic increment RETURNING
  (concurrent revokes mint different tokens/codes), and
  credential apply gained a version guard plus savepoint
  collision bump+retry, so an allocation clash no longer
  fails the caller's whole transaction. Activation issuance
  serialises on the event row lock — parallel issues leave
  exactly one live code, superseded codes dead — and the
  funnel-state/operator-queue reads extracted to
  activation-state.ts (activation.ts 649 -> 561 lines,
  ratchet root-fixed, no cap raised). Five one-sided booking
  joins bound on both sides (layout-edit, seating-engine
  snapshot, booking-suggest, hall-reads listSeats, stats
  countMeals): a corrupt/foreign booking row yields no
  foreign label, lock, or count. Proof: tsc clean, targeted
  6 files 31/31, full suite 4 shards 639 files 6,330 passed
  / 0 failed / 5 pending (first pass 6,329/1 named ratchet
  failure, extraction + shard2 rerun 1,697/0; shard1 exit 1
  is the named bundle-budget unhandled class, JSON success).
  Gate 10/10 RED.
- Inventory35 (2026-12-23): pushed `f2d44e3`, CI #498
  literal Success 6m17s read by timed recheck. CI #496
  at `7bd43b6` literal Success (NightViz deletion, 4m52s) and
  CI #497 at `77afcf2` literal Success (Inventory34, 4m43s),
  both read by timed recheck. Automation and webhook audit
  seq allocation serialised like the agent-audit precedent:
  one transaction locks the subject row under the tenant
  predicate, then the constant-key advisory allocator lock,
  then MAX+insert under both — concurrent appends for
  different subjects/tenants can no longer land duplicate
  global seq. Webhook audit append also gains the tenant
  check it lacked: an entry naming another tenant's
  endpoint/delivery (or a ghost) is refused TENANT_MISMATCH;
  every caller appends only after the subject exists under
  its own tenant. No UNIQUE(seq) migration (would fail over
  duplicates the race already wrote). Gate 10/10 RED.
- Inventory34 (2026-12-23): CI #495
  at `9e3cf7d` literal Failure — orphaned remote NightViz.tsx
  used dict keys deleted in Inventory33 (file deleted locally,
  deletion never pushed); root fix deleting that one remote
  file (zero code importers, GitHub search verified) landed
  `7bd43b6`, CI #496 literal Success; Inventory34 pushed
  `77afcf2`, CI #497 literal Success.
  Tenant scope: door still-outside/check-in/sections joins and
  guests/CSV/host-calm bookings joins bound to the guest's own
  event — foreign labels/VIP crowns, foreign-booking admission,
  and replay CONFLICT oracle closed. Agent audit seq allocation
  serialised under an advisory allocator lock (parent-row lock
  alone cannot fix a global MAX+1). Dictionary: last 4 test-only
  menu keys deleted, generic save label added (3,033 -> 3,030
  per language, parity exact); walk-in/separate-halls save
  buttons no longer say "Save deadline rule". Separate halls:
  version-gated poll + focus refetch, selection pruned on
  reload, honest stale. Door counters Home vs Night judged
  distinct decisions, both kept. Full suite 4 shards 6,293
  passed / 0 failed / 5 pending, tsc clean. Gate 10/10 RED.
- Inventory33 (2026-12-23): CI #494 at `1fdd19b` literal
  Success (Inventory32). VIP-unseated badge moves from Night
  to Home, where VipAssign actually lives — with the door off
  the Night room does not exist, so the badge vanished; Home's
  next step now points at #vip seating when guests need nobody
  but VIPs are unseated. Seat hold/assign reads are scoped to
  the guest's own event (cross-event seat oracle closed, same
  tenant-scope pattern as seat-pick/booking-change). Separate
  halls: assignment list load is honest — skeleton while
  pending, never zero counts, failed reload keeps the known
  list under the notice, refetch only after a completed save.
  Dictionary: 34 more proven test-only keys deleted en+ar
  (3,067 -> 3,033 per language, parity exact) plus dead
  agentCopy.loadError. Gate remains 10/10 RED until humans,
  real phone, and Shady's eyes pass.
- Inventory32 (2026-12-23): CI #493 at `a29d3be` literal
  Success (Inventory31). Seating rules: add/remove and
  must-apart enforcement are one transaction under the
  event-row lock, list joins tenant-scoped with explicit
  columns — concurrent duplicate/opposing rules cannot both
  land, a failed enforcement rolls the rule back instead of
  showing an unenforced rule, and a corrupt cross-event row
  reads "Removed guest", never the foreign name. Settings:
  deadline-disposition and walk-in policy forms render from
  SettingsForm props (delete-first) instead of self-fetching
  and silently disappearing on any load failure. Prepared
  room: one auth load and one occasion selection owned by
  the room (was four fetches and four divergent selections),
  approvals refresh failure keeps the known list with
  in-place retry. Print runs: version allocation under the
  event-row lock, concurrent managers get distinct versions.
  Dictionary: 34 proven test-only keys deleted en+ar
  (3,101 -> 3,067 per language, parity exact). Gate remains
  10/10 RED until humans, real phone, and Shady's eyes pass.
- Inventory31 (2026-12-23): CI #492 at `c7a3ad0` literal
  Success (Inventory30). Seat-pick requests: explicit
  columns, every JOIN tenant-scoped to the request's own
  event, bounded oldest-first list — a corrupt row naming
  another event's guest/seat surfaces only fallbacks, never
  that event's name or labels, and stays visible to deny.
  Link-resend dedupe is atomic: check-then-insert runs in
  one transaction under the guest-row lock, so concurrent
  asks land as one host-visible row (rolling-hour history
  kept, no UNIQUE constraint destroying it). Hall 3D:
  seat-screen bridge skips whole-hall projection on frames
  where camera matrices, seat list and canvas size are
  unchanged (exact points, never stale); room skirting and
  foil trim are two instanced draws instead of eight meshes,
  same transforms/materials (typical hall draw submissions
  23 -> 19/frame, lab arithmetic, not phone FPS). Gate
  remains 10/10 RED until humans, real phone, and Shady's
  eyes pass.
- Inventory30 (2026-12-23): CI #491 at `172e287` literal
  Success (6m57s; Inventory29 `a174ced` CI490 openapi
  oasdiff was the documented intentional breaking contract
  2.0.0). Prepared room: first-load failure and stale
  refresh now show load-failed/stale honesty with in-place
  retry instead of empty zones or silent stale lists.
  Occasion ceremony: countdown wakes only when rendered
  time changes (minute flip / midnight / event start /
  replies-close), quiet-days and none modes tick too,
  hidden-tab refresh, opening timer cleared on unmount.
  Link resend: phone proof returns no internal invite path
  by construction, revoked/foreign snapshots yield no path,
  duplicate asks refresh one host-visible row, resend list
  tenant-scoped with explicit columns and a bound.
  Dictionary: dead `mealRequired` pair deleted (3,102 ->
  3,101 keys/language, parity exact), Arabic repeated
  placeholder fixed, internal-state/ghost copy removed.
  Hall 3D: empty instanced meshes no longer mount
  (typical hall draw submissions 27 -> 23/frame, lab
  arithmetic, not phone FPS). Gate remains 10/10 RED
  until humans, real phone, and Shady's eyes pass.
- Inventory29 (2026-12-23): CI #489 at `212a6a5` literal
  Success (4m46s; Shady reported it first — F11, timed-recheck
  prevention on the board). Security: resend-by-phone no
  longer returns the invitation link — name+phone+event are
  identifiers, not proof; a match only records a host-visible
  request under one neutral answer (no token disclosure, no
  membership oracle), guests see a neutral "request received"
  state EN/AR and the host resends themselves, entry-code
  recovery unchanged, plus a 20/min per-identity aggregate cap
  bounding distinct entry-code guesses; OpenAPI resend
  contract updated; intentional breaking change (phone
  response no longer carries invitePath/guestName), contract
  version 1.5.0 -> 2.0.0 per docs/versioning.md — oasdiff
  ERR on CI490 is that documented break, gate not weakened. Webhook settings: failed copy of the
  shown-once signing secret says so in place EN/AR, a
  create/rotate response with no secret alerts instead of
  reading as done, a switched-off endpoint is no longer
  submitted as chosen; integrations overview first-load
  failure shows load-failed + in-place retry instead of
  loading forever, a successful action whose refresh fails
  keeps its result (secret preserved) and marks the list
  stale — never "reload and try again"; double submits post
  once. Cost: wedding-film countdown wakes once per minute
  at the displayed-minute flip (was 1s tick, 59 identical
  renders/min, running forever past the event), pauses in
  hidden tabs, refreshes on return, stops at event start;
  money saving ~0 honestly, guest-phone CPU/battery.
  3D hall GPU disposal audit: disposal proven complete
  (10/10 imperative geometries manually disposed, JSX
  materials + instanced meshes R3F-disposed, no textures)
  locked by guards; SeatScreenBridge per-frame project
  closure memoised once. Package completeness checked
  file-by-file (imports resolve, no file edited this round
  outside the paths list, test read targets in package or
  pre-existing on remote — F15 prevention). Full suite on
  the exact tree: 2 shards 615 files passed/1 skipped, 6,195 tests passed/5 skipped, zero test failures, one named vitest-worker onTaskUpdate timeout unhandled in shard 1 (exit 1 on that alone). Gate 10/10 RED, pricing
  deferred, lock OFF.
- Inventory28 (2026-12-23): CI #488 at `386a905` literal
  Success. Silent-load bulk/share honesty, hall3d poll identity,
  AI organizer-query privacy (guest names no longer reach the
  phrasing model; deterministic body + protected terms only),
  retention/erasure docs truth, demo-reset and audit sync.
  Package completeness rechecked file-by-file (every pushed
  test read target and new import in the paths list or already
  on remote head — F15 prevention); full suite on the exact
  tree 610 files passed/1 skipped, 6,157 tests passed/5
  skipped, one named vitest-worker onTaskUpdate timeout
  unhandled, tsc clean. Gate 10/10 RED, pricing deferred,
  lock OFF.
- CI487 root fix (2026-12-23): CI #487 at final head `c2b5f77`
  literal FAILED (run 51317126357) — `silent-load-siblings`
  structural pin expected `LoadFailedNotice`/`onCalmRetry` in
  `CateringFreeze.tsx`/`PrintSection.tsx`, but those files (and
  `useHostCalm.ts`, whose `error`/`retry` the already-pushed
  Dashboard consumes) were never in the push list; they sat in
  the next local package while the test shipped. Same F15
  file-list class as CI483, and Shady reported the failure
  first (F11). Fix ships exactly the three omitted files;
  pre-push completeness rule: every pushed test's read targets
  and every pushed file's imports must be in the paths list or
  verified identical on remote head before pushing.
- Inventory27 parallel + CI483 root fix (2026-12-23): CI #483 at
  `990d9ca` literal FAILED (run 51279716561, typecheck/test/build/
  lighthouse) — root cause: the 24-file Silent26 push omitted
  `src/components/ui.tsx`, so `LoadFailedNotice` was missing on
  remote while GuestManager/SettingsForm/TeamPanel imported it;
  local full suite was green because the file existed locally.
  Fix ships ui.tsx (single-hunk diff vs remote) merged with
  Inventory27; full suite re-run on the merged tree before push.
  Inventory27: silent-load
  siblings — wedding-film legacy + editor shell failed load no
  longer strands/overwrites stored film (honest notice + retry,
  editing held), separate-halls counts held on failure, door
  openGuest 403 re-locks PIN gate; intentional best-effort paths
  characterisation-pinned. Cost delete-first: unwired
  model-routing/result-cache deleted (zero production callers,
  wiring saving ~0 honestly), AI create prompt template names
  capped 20x120 chars (normal-call saving ~0, unbounded tail
  removed). Security: host event delete now removes/scrubs all
  event children in one transaction (FK children previously made
  labelled/published events undeletable; guest-data rows no longer
  survive), pass unlinked, 410 tombstones preserved; IDOR/mass-
  assignment/guest-token characterisation-proven. Gate 10/10 RED,
  pricing deferred, lock OFF.
- CI482 root fix + Silent26+Motion (2026-12-23): CI #482 at
  `cafffec` literal FAILED (test job, run 51222780354) — one
  test, `tests/v251.test.ts` scoped-listing PIN check: raw
  substring search for "1357" collided with digits in the
  Date.now() event name/timestamp; no PIN leaked. Root fix,
  no test weakened: structured value check (no doorPin key,
  no field equals the PIN) in both v251 PIN tests, sibling
  digit-substring checks hardened the same way
  (access-activation full reference, event-create PIN echo
  with digit boundaries). Motion patterns moved from globals'
  shape-system section (pinned logical-only) to identity.css
  last layer; shake is a physical, RTL-origin-aware nudge.
  Silent26+Motion: GuestManager bulk-history silent load honest +
  extraction 614->538; SettingsForm/TeamPanel malformed/race/
  false-success siblings fixed; AI chat output cap per draft
  kind (worst-case bound only); hall3d non-round tables/VIP
  crowns instanced (draw calls 80->2 simulation, not phone FPS)
  + phantom-instance count fix; own motion tokens/patterns
  (success check draw no confetti, error shake origin RTL-aware,
  count badge pop on change only, icon-swap defined unwired),
  reduced-motion final state, first paint visible. Gate 10/10
  RED, pricing deferred, lock OFF. Package pushed
  (24 files, Shady present); CI #483 IN PROGRESS — result
  not yet read, coordinator monitors the literal alone;
  live EN/AR mobile + eyes/phone still owed.
- Inventory25 (2026-12-23): RSVP approval choice removed from
  market-readiness open decisions (settled case-based, F13);
  approval-queue honesty (server failures no longer counted as
  declined or silently cleared, load failure ≠ empty queue);
  hall3d seat bridge zero per-frame allocation/layout reads;
  Vision output capped at 8192 tokens (last uncapped AI path).
  Head record: Union23 `9a8e8e5` CI #480 literal Success;
  Parallel24 `6b199c0` CI #481 literal Success (run
  51213038672). Live EN/AR mobile still owed; gate 10/10 RED;
  pricing deferred until platform finished, lock OFF.
- Parallel round (2026-12-23, pushed in Parallel24 `6b199c0`,
  CI #481 literal Success):
  Union23 head `9a8e8e5` pushed (46 files), CI #480 literal
  Success; live EN/AR mobile owed. Fixes in that batch:
  organizer stale-error notice cleared on save success (7 sites);
  hall3d antialias off on degraded budget (low-end/>600 seats);
  stranger protocol publish step added (11 steps, lock-OFF
  refusal is not a publish pass); Gemini text output caps
  (default 1024, ceiling 4096, per-caller scaled). Gate 10/10
  RED, verdict FIX-closer, rating zero until eyes/phone PASS.
- Parallel round 2 (2026-12-23, pushed in Parallel24 `6b199c0`):
  DECLINED VIP no longer badges Night / counts vipUnseated;
  `#night-report` anchor opens Night (doorless falls back Home);
  door protocol step 1 corrected to the full door link
  (fragment credential, bare link is a negative check, never
  photograph link/PIN); hall3d shadow map baked once, re-baked
  only on caster-signature change (no per-frame depth pass);
  invite polling phase-aware (30s far phase, 3s inside 24h/
  live/urgent, stopped >12h after start; far-phase requests
  -90% per open tab-hour, day-of saving 0 by design).
- Head record (2026-12-23): head `a97d4a5`, CI #478 literal
  Success (root fix + Delete22, superseding CI #477 FAILED at
  `d241537`). Pricing DEFERRED by Shady 2026-12-23 until the
  platform is finished, then operating/scaling costs recalculated
  before final pricing/margin; founding amounts remain live test
  amounts only, lock OFF, no payment taken, no payment number
  invented/displayed, no price/lock change before then. RSVP
  settled case-based; axe manual-local only (CI wiring held);
  token HIGH narrowed not closed; email fail-closed.
- Head record (2026-12-22 late, superseded above): Eleven22 head `d241537`; CI #476
  literal Success at Cards22 `4e08c04`; CI #477 at `d241537`
  literal FAILED (test job) — root cause: Lane C localized the
  help docs exit (`localizedHref("/docs", lang)`) but the
  pages-audit source pin still asserted the bare `href: "/docs"`;
  the pin now asserts the stronger localized truth and forbids
  the bare href, no test weakened. The same full-suite run also
  caught two more Eleven22 breaks CI would have hit:
  `buildAttentionQueue` deep-imported past the access feature
  boundary (now exported from the feature index, imports via
  the public API) and `operator.ts` at 610 lines over the
  600-line ratchet (header condensed, 590, no cap raised). Prior
  lineage: CI #471 literal Success at `f3380ca`, teddy-cards
  `9f341c3` CI #472 literal Success, axe head `5484303` CI #473
  literal FAILED (inventory classification vs held ci.yml step,
  root-cause fix below, no test weakened), union fix `15ed9b6`.
  Lock OFF, no payment taken, no payment number invented;
  pricing reopened (live test amounts only); email fail-closed;
  token HIGH narrowed not closed; axe manual-local, not CI-wired.

- Delete/merge lane (2026-12-22): removed provably dead code only
  (knip + repo-wide reference grep, zero references incl. tests/
  docs/dynamic): `isRowHallHall`, `isAgentToolName`,
  `requestIdFrom`, photo `MAX_PHOTO_BYTES`/`MAX_PHOTO_DIMENSION`/
  `ALLOWED_PHOTO_TYPES`, `proposalResultCache`, `mealSchema`,
  `guestDesignNameClass` re-export, `PERSONA_ACCENT`,
  `solutionPath`, and the unused `@fontsource/montserrat`
  dependency (imports were already deleted; lock updated).
  No behaviour change; no test weakened or deleted. Held as
  decisions, not deleted: `AgentEntryCard` (ready to mount),
  `ChristmasEdition` (seasonal band off landing), dict-key and
  duplicate-helper merges.

- Honesty fixes (2026-12-22, 5 parallel board cards): door
  credential create/revoke/PIN failures now surface an error
  instead of silently looking done (failed revoke keeps the link
  visible); separated-hall guests at the wrong entrance get
  WRONG_HALL guidance to the other hall instead of "no confirmed
  booking"; agent approval panel shows Done only when the
  operation actually succeeded and refreshes on refusal. MCP/
  WebMCP exposure remains closed pending verified permissions,
  approval and audit. Fail-first tests card1/card3/card5.

- CI #473 root-cause fix (2026-12-22): axe head `5484303` failed
  the test job — `test:a11y` was classified "ci" in
  `scripts/test-inventory.ts` while the ci.yml step is held back
  (push credential lacks workflow permission), so the inventory
  gate and both comprehensive-testing plan checks failed on the
  contradiction. Classification corrected to "manual", matching
  the manual-local gate truth everywhere else; it flips back to
  "ci" in the same push that lands the workflow step. No test
  weakened or deleted.

- Recovery-guard audit (2026-12-22, gate22): scratch-PG and
  pg-race guards now refuse any query string in the Postgres URL
  — pg-connection-string lets `?host=` override the URL hostname,
  so a loopback-looking drill/load/race URL could have connected
  to a remote database. Fail-first tests in
  `tests/maturity-b-load-pool-drill.test.ts` +
  `tests/pg-race-door-gate.test.ts`; local scratch backup drill
  re-run PASS (58 tables, 137 rows, restore+verify 1,393 ms).
  Neon branch drill still NOT run — recovery gate stays RED.
- Business model REOPENED (2026-12-22 19:24 EET): the founding
  amounts approved earlier that day (entry below) are live test
  amounts only, under review — not right/not most suitable as
  settled prices, operating costs not properly calculated,
  invitations are a niche and the organizer (individual or
  company) is the core. A research-backed corrected model with
  unit economics is owed for Shady's decision; no price or lock
  change before it. Lock stays OFF, no payment taken yet;
  refund policy approved 2026-12-22 stands.
- CI record (2026-12-22): CI #471 literal Success at head
  `f3380ca` (superseding failed CI #469 at `c15957e`); teddy-cards
  head `9f341c3` CI #472 literal Success. Live EN/AR mobile
  visual + Shady's eyes/phone PASS still owed; verdict stays
  FIX-closer, rating zero until then.

- Axe accessibility gate (2026-12-22): axe-core +
  @axe-core/playwright 4.14.1 (MPL-2.0, devDependencies only, no
  runtime dependency) adopted as a zero-violations WCAG 2.0/2.1
  A+AA gate (`tests/visual/axe-a11y.spec.ts`, `npm run test:a11y`)
  on landing (/en, /ar), templates, pricing, studio and the token
  guest invitation, EN + AR at 390px plus landing dark. Gate is
  manual-local for now (`npm run test:a11y` against a scratch
  server, beside the screens run): the CI screens-job wiring is
  NOT landed — the push credential lacks workflow permission
  (403 on `.github/workflows/ci.yml`), so that one file is held
  back until a workflow-scoped push can land it; no CI claim is
  made until then. Complements the lighthouse >= 0.90 score gate (a score
  tolerates violations; this does not). Fail-first: a seeded
  in-memory page (never shipped) proves image-alt, button-name,
  label and color-contrast are detected. No rule disabled;
  wcag22aa and best-practice rules explicitly out of scope in the
  spec header, deferred to their own card. First real scan found
  one serious rule everywhere — label-content-name-mismatch
  (WCAG 2.5.3) on the language toggle, the landing proof-frame
  link and the template world cards — fixed at root (accessible
  names now contain the visible text; intent as sr-only prefix),
  no exclusions. The visual global setup was repaired for
  account-based creation (it had silently broken: anonymous
  create answers 403 ACCOUNT_REQUIRED) by registering a throwaway
  scratch account per run.

- Teddy operation cards + cohesion (2026-12-22): venue-layout
  approval card renders its exact tables/seats counts (was
  hidden); approvals load failure is an honest error, not stuck
  loading, and recovery clears it; card expiry judged at render
  (no Approve offered after expiry); Prepared room one waiting
  heading. Fail-first `tests/teddy-cards-cohesion22.test.ts`.
  No auto-send; approval stays the organizer's tap.

- Parallel finish round (2026-12-22): Inter + IBM Plex Sans
  Arabic adopted self-hosted (Montserrat deleted, Arabic
  letter-spacing guard); organizer Home fact line with people
  units, approved-only guest counts, visible Saved feedback;
  door manual/walk-in offline same operation id, verdict
  vibration for every outcome, hall 3D render budget, QR
  failure fallback; door PIN header-only (`?pin=` fallback
  removed), email fail-closed pinned (no sender faked, domain
  decision pending); docs truth + stranger/door-camera
  protocols prepared (humans/phone NOT yet run). Token HIGH
  narrowed not closed (operator backfill/soak/contract gated);
  lock OFF, no payment taken yet. FIX-closer, rating zero
  until Shady's eyes/phone PASS.

- Cohesion22 public slice (2026-12-22): landing sample badge in
  flow (was clipped at the arch edge); organizer strength shown as one connected occasion journey (guests/replies, hall/seats, meals, door/team) in the organizing entrance, wedding emotion first, sample-night proof moved there from under the wedding artefact; public templates get a
  public header (brand/sign-in/toggles), not the signed-in spine
  that read as an app bottom-nav; pricing/help/privacy summary
  arch calmed from a giant empty dome, amounts tabular sans;
  wedding seal/foil/tap-pill flat brass (gold gradients deleted),
  envelope one arch keyline (flap diagonals + cover frame
  deleted), cover shorter so names clear fixed overlays; studio
  preview drops its extra arch well, header compact, bottom
  clearance for teddy/pill/nav (teddy untouched); Arabic
  letter-spacing removed from studio/template eyebrows, Arabic
  eyebrow hierarchy by weight/size with line-height air. Spec
  fonts (Inter/IBM Plex Sans Arabic) NOT adopted this slice:
  package install blocked by disk quota in the work tree, so
  Montserrat/Cairo + Cormorant/Amiri/Great Vibes stay and only
  hierarchy was fixed — named honestly, not claimed. Verdict
  stays FIX-closer, rating zero until Shady's eyes/phone PASS.
- Cohesion22 organizer heart (2026-12-22): delete/merge pass on
  the organizer/guest/door rooms. Nearest occasion said once on
  account home (TodayHero owns its count/next step; its card no
  longer repeats them, New occasion is a quiet link); capability
  choices moved from above the guest list to one quiet Home row
  and the after-night report to Night (Home when doorless, no
  ghost room); template storefront folded behind one quiet row
  in the Invitation room and Edit demoted from a second filled
  primary; guests summary pluralised with people/invitations
  separate and the paste hint no longer sends hosts to another
  room; door typed-code and walk-in demoted to quiet doors so
  scan is the one filled step, offline wording only when truly
  offline; guest ticket has one hall door and a quiet calendar
  row; paste stays first with file upload a quiet door, and
  door/VIP party sizes carry their people unit, never bare;
  room doors name meals/door-team strength capability-true,
  and guest save says it saved (units, nobody messaged). Verdict stays FIX-closer until Shady's eyes/phone pass.
- Cohesion system cleanup (2026-12-22): delete/merge before
  adding, measured against the visual-system spec. Orphan CSS
  for deleted surfaces removed from the rule layers (57 dead
  classes / 92 rules + 4 orphan keyframes in globals.css,
  7 classes in identity.css; dynamic `ds-band-*`/`world-hero-*`/
  `world-name-*` classes verified live and kept; test-pinned
  classes for still-named surfaces stay and are listed as
  remaining). 11 dictionary keys referenced by nothing deleted
  from both dictionaries; 61 further keys referenced only by
  tests pinning retired surfaces stay until those pins retire
  with their surfaces (deleting them broke tsc + those tests —
  root-caused, not stacked); no live copy changed. The last eight hand-rolled share cards
  (root layout, templates, the four solutions pages, both
  invite metadata surfaces) now spread the one
  `publicShareMetadata` helper — invite previews gain the
  type/site-name/locale they lacked; title/description/image
  unchanged. Two orphan alpha tokens deleted. `/pricing`
  joins the first-load bundle budgets. No visual redesign, no
  flag flip, lock still off, no payment taken yet; verdict
  stays FIX-closer until Shady's eyes and phone pass.

- Design transformation (2026-12-22): art-directed whole-platform
  pass from the imagined-screens specs. Public face: landing hero
  is the arch doorway with the sample seal as the one distinct
  element and one gold step, paragraph wall and demo-disclaimer
  headline deleted; templates lead with heading + one emotional
  line per world and exactly two actions; pricing honesty banner
  said once (founding disclaimer 3x→1x), couple amounts first,
  refund as short rows; help/privacy open with a plain summary;
  studio names appear live inside the arch. Organizer heart:
  dashboard masthead deleted for a 48px bar + emotion line, one
  filled button per screen, counts once with units (parties ≠
  people), Night exists only when the door is on (confirmation-
  only and hall/meals-only occasions are three complete rooms,
  hall/seats in Home, meals in Guests, door PIN only in Night),
  guests summary owns the counts with WhatsApp paste behind one
  quiet disclosure, door merged to one count line with colour-
  field verdicts, guest reply/ticket sticky with the code large
  only when the door is on. Visual system: 60-30-10 and brass
  ≤3% budgets as tokens, Arabic/motion/radius/elevation token
  sets, gold gradient token deleted for flat brass, raw rgb()
  literals replaced by alpha primitives, AA ratios measured and
  recorded in DESIGN.md. Verdict stays FIX-closer until Shady's
  eyes and phone pass.

- Refund terms (2026-12-22): Shady approved — full refund
  before publish; full within 14 days of paying if unsent to
  guests; after sending, free postponement keeping the same
  link and entitlement or the amount held as credit for
  12 months on cancellation; full refund on material platform
  failure. One shared RefundTerms rendering + dictionary copy
  (EN/AR) on /pricing and /help, lock-off/no-payment-yet truth
  stated plainly; refundPolicy aligned over operator-verified
  facts only (unknown sent/payment facts never auto-refund),
  operator audit records the money outcome, guest protection
  unchanged. Credit-return execution stays operator-manual
  until paid opening — no automatic refund or sending, ever.

- Founding amounts (2026-12-22): Shady approved the exact EGP
  founding test amounts — Entry 699 and Complete 1,999 once per
  occasion, done-for-you 4,999 in total, organizer 2,999 per
  event, venue 2,499 a month only after a free pilot. One
  pricing leaf (`FOUNDING_AMOUNTS`) feeds /pricing, the funnel
  preview and llms.txt; home/help/journey copy names the
  founding amounts and the dictionary copies are test-pinned
  to the leaf. Ranges are gone everywhere. Founding test amounts, not final-forever prices;
  the access lock stays off and no payment is taken yet.
  (Refund terms were approved later the same day — entry
  above; email sender/domain remains a Shady decision.)

- Market-prep clear blockers (2026-12-22): pricing/help/privacy/
  docs share cards are complete again — a page-level openGraph
  object had silently dropped title, description and the seal
  image from chat previews; one `publicShareMetadata` helper now
  carries the whole card. Guest-credential backfill (operator +
  lazy) only writes a hash when the plaintext is unchanged, so a
  credential rotated mid-backfill can never receive the old hash
  (token phase-2 Step 0b race note closed in code; operator
  backfill/soak/contract still gated, HIGH narrowed not closed).
  Refund terms and email sender/domain remain decisions
  for Shady — nothing implemented ahead of them. (Refund terms
  were approved and implemented later the same day — entry
  above; email sender/domain remains a Shady decision.)

- Commercial pricing + demo journey (2026-12-21): Shady approved
  the hybrid shape and EGP test bands — couples once per occasion
  (entry 599–799, Complete 1,499–2,499 headline), organizers per
  event, venues/planners subscription only after a free pilot;
  free build/preview, exact amount confirmed before manual
  InstaPay/Vodafone Cash payment, gateway later. New public
  /pricing (joined to sitemap/robots/llms), Vodafone Cash channel
  end to end, funnel shows the test bands instead of legacy USD.
  No final price, checkout/gateway or refund claim; access lock
  not flipped; no band gates a feature in code. Landing sample
  now leads with the wedding sample guest door plus a quiet
  organiser link; Meridian demoted to a quiet line naming
  seating, meals, QR door and team; venue hall-twin stated as a
  stylised twin from the organizer's layout. Verdict FIX-closer
  until Shady's eyes/phone pass. Independent FIX review same day:
  /pricing + llms now say plainly nothing is locked today (no
  payment-opens claim while the lock is off), funnel copy drops
  the guest-cap package the bands never named, the wedding
  artefact stands without the demo row with Meridian as quiet
  text links, the 3D legend renders once (always, view-only
  included), the sample seat map follows dark mode, the arrival
  push eases slower and a resize no longer kills Skip, and stale
  pricing-undecided doc blockers were corrected. CI #464 fix:
  /pricing stays in the platform map unlisted (three listed
  starts keep the choice diet; help/footer carry the link) and
  the sample seat step loads behind its own dynamic boundary
  so the demo layout + SeatMap leave the sample first load
  (bundle budget).

- Conversion measurement (2026-12-21): the visit funnel can see
  the Arabic beachhead again — `/ar|/en` public routes keep
  their language prefix in redacted analytics (bucketed UTM and
  persona survive on entry routes; prefixed app/guest/door
  paths still fail closed), and `/studio` + `/solutions/egypt*`
  bucket as create/discovery instead of other. The operator
  overview gains window-aligned 30-day actuals — signups,
  creators, occasions created, published, paid passes with
  revenue by currency — counts only, demo excluded, derived
  from existing timestamps: no counter table, migration, custom
  event, cookie or new page. Spec card and taxonomy in
  `docs/growth-measurement.md`.

- Operator attention queue (2026-12-21): Platform Admin now opens
  with one calm "Needs you" list, counts only — pending erasure,
  dead-lettered automation and webhook deliveries, live support
  grants, waiting activation and over-cap storage accounts — so
  stuck work is never buried inside aggregate statistics. Same
  aggregate-only privacy contract: no client identifier, reason,
  endpoint or guest value is selected; the fail-first test seeds
  recognisable secrets and proves none appears. No new page,
  migration, permission or sending path. The public title/tagline
  now also leads with the invitation in both languages; seating
  no longer headlines a confirmation-only wedding.

- Transform6 remainder spike verdict (2026-12-21): two clean
  production builds at 25d2af3, identical CSP hash manifests
  ({} — zero prerendered HTML exists to hash; public routes
  still dynamic under the per-request nonce). Decision: stay
  dynamic-nonce until the root-layout split creates a static
  group; security gate wins over static. Stale referer-
  negotiation wording removed from ADR + this changelog
  (links carry language; no-referrer). Stranger text audit:
  offer copy passes, EN landing extraction anomaly + seat-
  first title flagged for live-browser/human proof, not
  assumed. Token phase 2 unchanged: operator backfill + soak
  + contract named, HIGH narrowed not closed.

- CI #454 fix (2026-12-21): Transform6 localized the public links,
  prefixed the sitemap (/ar + /en per public path) and added
  scripts/csp-hash-manifest.ts, but four sibling pins outside the
  affected breadth still asserted the old truth — trust-footer
  /help anchors, the marketing sitemap exact list — and the new
  script was unclassified in scripts/test-inventory.ts, which also
  failed the pre-marketing plan checks that embed the inventory.
  Pins strengthened to the localized truth (never weakened), the
  spike script classified entry. Lesson, again: the final-tree
  full suite must complete locally before push; CI must never be
  the first full run.

- Transform6 public language URLs (2026-12-21): the URL owns the
  language on the public face — /ar/… and /en/… canonicals with
  Arabic x-default (Egypt + Gulf first), unprefixed arrivals
  negotiate once (cookie → Accept-Language → Arabic;
  internal links carry the prefix, never inferred) via 307, legacy ?lang= links land on the prefixed
  canonical, and the toggle navigates between twin URLs.
  App/guest/door URLs and cookie language are untouched; CSP
  stays per-request nonce (static prerendering not claimed —
  hash-manifest spike instrument in scripts/csp-hash-manifest.ts,
  verdict still owed with independent security review). Stranger
  meta copy now leads with the invitation. Guest-token phase 2
  sequencing verified at Step 0b (backfill hashes existing
  credentials, conditional updates, counts only); operator
  backfill + soak + contract remain named, HIGH narrowed not
  closed.

- CI #452 fix (2026-12-21): the scratch concurrency + pg-race
  scripts seed guests under tsx with NODE_ENV unset, so credential
  derivation correctly refused the dev pepper (operator-shell
  protection) and both jobs died at seed time while vitest stayed
  green. Each scratch-only script now declares NODE_ENV=test when
  unset (explicit production still fails closed without a real
  pepper); pinned by tests/race-scripts-test-env.test.ts.

- Guest credential derivation phase 1 (2026-12-21, migration 052):
  new/rotated guest tokens + entry codes are derived from guest id +
  version counters + operator pepper (`GUEST_TOKEN_PEPPER`, env only,
  set before deploy) and never stored usable — DB holds SHA-256/HMAC
  lookup hashes only; re-display recomputes, tombstones hash-only.
  Legacy guests keep working (hash-first lookup, plaintext-verify
  transition fallback, lazy + script backfill); production minting
  fails closed without the pepper. Phase-2 contract (drop plaintext
  columns) named in docs/adr-guest-credential-derivation.md — the
  plaintext-at-rest HIGH is narrowed, not yet closed.

- Transform5 (2026-12-21): landing demo card cached 5min
  (minimal projection, no guest data), force-dynamic removed
  from public pages (static split blocked by per-request CSP
  nonce + lang cookie — ADR docs/adr-public-pages-static-csp.md,
  CSP not weakened); 108 proven-dead dictionary key pairs
  deleted en+ar; security review fixes: one JSON-LD serializer
  for all sinks, door PIN no longer sent in URLs (header only),
  CSP upgrade-insecure-requests in production, backup docs
  corrected (guest credentials plaintext at rest named HIGH,
  hashing slice owed); Neon preview-branch restore runbook in
  docs/backup-drill.md (drill not yet run, no proof faked).

- Transform4 /templates performance (2026-12-21): the
  templates loading skeleton now mirrors the real gallery
  (lede, 4 launch cards, 2-abreast shelf) instead of a ghost
  pill row + 6 short cards, with each skeleton hero at the
  fixed globals height for its card (8.5rem, wedding arch
  9.5rem, graduation frame 8rem) — an aspect-scaled hero ran
  ~178px on desktop against the real fixed 136px and shifted
  the shelf up on swap. The card heroes and halls band needed
  no new reservation: globals already fixed their heights
  (.world-preview .world-hero, .ds-band), so no inline
  duplicate is kept. Only the first card photo is
  priority/preloaded (the LCP candidate), the rest stay lazy,
  and photo `sizes` matches the real card width so Slow-4G
  phones stop fetching an oversized srcset step. No
  static/ISR/CSP change (separate security review).

- Transform4 door zaffa-rush fixes D1–D4 (2026-12-21): scan
  canvas capped at 960px longest side + camera width ideal 1280
  (jsQR no longer chews full-res Android frames; fallback kept);
  rapid family scans race-proof — a sequence token means only the
  latest scan owns the result card, a slow first POST resolving
  last can no longer overwrite the next guest; one operationId
  per scan shared by the online POST and the offline queue, hung
  POSTs abort at ~8s into that queue (server dedup counts it
  once); already-entered is unmistakable — amber border, warning
  triangle, the word as hero (EN/AR), triple buzz vs one short
  buzz for a fresh entry, party size promoted, aria-live polite.
  Real-phone camera/vibrate proof still Shady's.

- Transform4 settings dissolution (2026-12-21): the settings
  page is gone — every field lives in its room (occasion
  details + delete in Home, invite words/look/identity/editor
  in Invitation, questions + reply rules in Guests, hall/
  meals/door in Night; confirmation-only keeps the quiet
  optional line in Guests, no Night ghost). The old route
  redirects hash-aware into the owning room; legacy anchors
  open their room. Room saves send only changed fields, so
  one room can never clobber another's edit. SettingsGroup,
  the sticky group nav and the page header deleted.

- CI #447 fix (2026-12-21): shell-scope T-SH.15 still pinned
  assistant registration on the old standalone guests page;
  Transform3 made that address a redirect into the Guests room
  of the event page (which registers). Pin updated to the six
  real host pages (Studio included) and asserts the redirect
  registers nothing; guest/door exclusion unchanged.

- CI #446 fix (2026-12-21): Transform3 moved GuestManager into
  the Guests room (section pins 16→17, named; old guests
  address redirects to the room; journey card + dead copy
  deleted); the WhatsApp paste hint keeps its
  VIP-reserved-from-dashboard guidance in both languages;
  guest code copy is human «رمزك» (Your code), never internal
  «رمز الدخول», pinned by the jargon purge; Settings keeps
  its edit-anytime note without the guide card.

- CI #441 fix (2026-12-20): four older source-pin tests still
  pinned surfaces Transform2 deleted (Share anchor, duplicate
  back link/arrow, repeated Home eyebrow) — pins updated to
  assert the new truth more strongly; no product code change.

- Transform2 surfaces (2026-12-20): guests journey card names
  the Invitation room with one link and dictionary copy (the
  retired section name and duplicate back link are gone); the
  seat-map legend labels the held state (colour + ring + word,
  never colour-only); the door states offline the moment it
  happens, before any scan queues; the dashboard masthead drops
  its repeated room eyebrow. Package description names the
  platform. Pinned by `tests/transform2-surfaces.test.ts`.
  Settings dissolution, GuestManager rewrite and camera-library
  change remain named next slices, not done here.

- Organizer rooms P3 (2026-12-20): the occasion dashboard's five
  places (Overview/Guests/Hall/Door/Share) become four rooms —
  Home · Guests · Invitation · Night. Home: phase line, ONE
  Needs-you (readiness + AI strip surfaces deleted), counts once,
  three calm doors (two when no hall/door/meals — Night absent,
  no ghost). Invitation room: phone preview is the real guest
  renderer sealed, data-true Share below, Edit mounts the
  existing editor unchanged. Night: hall/seats, door team
  credential + PIN (moved out of Settings, which now points
  here), catering, print. Bottom bar = the rooms; People &
  access joins the rail. Account home drops the smart-strip
  duplicate — one Needs-you. Legacy place hashes land in their
  room. Settings dissolution beyond door access, editor
  redesign and template masterpieces remain named next slices.
  Pinned by `tests/p3-organizer-rooms.test.ts`.

- Simplification slice 2 (2026-12-20): ONE Create. Spine Create
  is a single direct door to the studio (occasion, names,
  design, share) — the three-start menu (studio / new occasion
  / starting designs) is deleted; landing invitations entrance,
  signed-out home, demo banner, journey step and launch-4
  template cards all land on the same Create (occasion preset,
  saved draft never clobbered). Starting designs and the
  professional hall/seating/door setup become quiet disclosures
  inside Create; AI describe stays the teddy assistant there —
  no separate AI door. Dead TemplateFinder + its lib + finder
  i18n keys deleted EN/AR. Teddy vs lost-pill untouched.
  Pinned by `tests/simplify2-one-create.test.ts`.

- Simplification slice 1 (2026-12-19): delete pass, one way per
  job. Dead landing components (PersonaCards, OccasionsDoor,
  OrganizerFrontDoor) and their src-dead occasions-door lib
  deleted; both command palettes (dashboard rail + home) deleted
  — every destination they repeated stays visible on the same
  surface (rail list, home divisions, spine); only the Ctrl-K
  accelerator goes. Exclusive i18n keys and cmdk CSS deleted
  EN/AR. Studio/settings guides verified not duplicates of
  spine/help and kept; teddy, lost-pill, spine, contextual hints
  and /help untouched. Pinned by `tests/simplify1.test.ts`.

- Declutter round 4 (2026-12-19): persona gallery invitation
  cards lead (names/emotion above the phone fold), masthead
  prose + photo quieter, who/ritual/journey follow. Demo
  dashboard: header pills + demo steps one scroll row so
  exceptions/next step sit above the fold, sample labelled.
  Seeded home: nothing-needs-you quiet line, profile gold diet.
  Dark judged properly (next-themes) — no clear defect fixed.

- Declutter round 3 (2026-12-19): our crowding, successful-
  platform methods adapted to Arch identity, study never copy.
  Templates persona: who + ritual lead, journey rows/opt-ins
  summary-then-detail so invitations rise. Door: work leads,
  edition mark quiet at the foot. Dashboard Overview:
  exceptions first, readiness + assistant follow (assistant
  summary-then-detail), freeze action quiet — gold is the one
  next step. Signed-in home: no search over zero occasions,
  legacy-claim form summary-then-detail. Help: password/API
  summary-then-detail, price/refunds stay full. Subtraction/
  disclosure only, existing words only; guest invitation
  untouched. Pinned by `tests/declutter3.test.ts`;
  FIX-closer until Shady's eyes.

- Declutter round 2 (2026-12-19): methods of successful platforms
  adapted to our Arch identity, study never copy. Studio: the
  three questions are the one question on the page — editor steps
  wait one tap instead of stacking under the welcome; programme/
  section toggles are summary-then-detail. Dashboard: phone
  masthead leads with title/actions (photo panel desktop-only);
  account form is summary-then-detail in Overview. Help: journey
  numerals muted, gold means "start here" only. Subtraction only,
  everything one tap away; guest invitation untouched. Pinned by
  `tests/declutter2.test.ts`; FIX-closer until Shady's eyes.

- Crowding diet (2026-12-19, Shady: the platform felt crowded):
  subtraction only, measured before/after at 390/1280 EN/AR.
  Templates: second heading+lede removed, first invitation
  rises; one footer row. Studio: field labels muted (gold =
  the numbered step), floating preview pill quiet. Home
  signed-out: duplicate anchor chips and search-over-nothing
  removed (palette stays signed-in over own events). Landing:
  demo explained once. Help: breadcrumb repeating the title
  removed. Event cards: gold only for publish. Pinned by
  `tests/crowding-diet.test.ts`; FIX-closer until Shady's eyes.

- Perf slice — invitation HTML + door cap (2026-12-19): the
  full active dictionary no longer rides inside every page's
  RSC payload (was 210,460 B of the invitation's 236,302 B
  HTML, ~25-30 rps); it loads as a cacheable chunk, invite
  reads dedupe per request — HTML 24,851 B, 74.6 rps at
  conc=25 isolated, EN/AR. Door: 60/min is the anonymous
  entry-code guessing guard and stays; a verified door
  credential earns 300/min per event (600 global) for
  multi-lane large-event doors behind one NAT. Pinned by
  `tests/perf-invite-door.test.ts`; numbers in
  `docs/perf-budget.md`.

- Shape S10 Newcomer help finish (2026-12-19): `/help` is
  "I want to…" journeys (make / send / see replies / set up the
  door / reuse last time), each ≤4 steps in the person's words
  ending with one clear step onto the real screen — the generic
  getting-started checklist is gone and the trust footer links
  `/help#journeys`. Empty states teach by example with the
  action attached (zero occasions: names → working invitation,
  sample beside it; zero guests: send to one person first).
  One contextual teddy hint at a time on organizer rooms only
  (home, prepared), dismissible, dismissed never repeats
  (per-device, no tracking); never guest/door/formal. ⌘K home
  palette reaches Studio and the journeys; palette filter
  ignores case, Arabic diacritics and tatweel. First visit
  still makes a thing without a help page (landing → studio
  three questions). Pinned by
  `tests/shape-s10-newcomer-help.test.ts`; see `docs/ux-ia.md`.

- Shape S9 Visual system consolidation (2026-12-19, behind
  shape): one token source `src/app/tokens.css` imported first —
  Tier 1 primitives (12-step gold/neutral/burgundy/evergreen,
  foil, brand anchors), Tier 2 semantic (chrome roles,
  contrast-verified pairs, type/space/radius/motion), Tier 3
  component (`--card-*` / `--cta-*`); the seven layers keep rules
  only (no variable definitions, no raw hex — grep-pinned);
  one `.btn-gold` / `.card-admin` / `.card-live` definition site
  at the final computed treatment; per-page inline hex in
  `src/app` replaced by exact tokens (allowlist: global-error
  standalone, layout themeColor); tailwind colours resolve
  through tokens; contrast gate repointed to tokens.css, pairs
  >= 4.5:1. No visual change intended. Pinned by
  `tests/shape-s9-visual-system.test.ts`.

- Shape S8 Dashboard places (2026-12-19): the event dashboard is
  five real panelled places — Overview · Guests · Hall · Door ·
  Share — one visible at a time, legacy anchors land in their
  place; Share replaces the Templates/Print menu labels; off
  capabilities remove their tab (confirmation-only has no Door
  anywhere, hall-view is look-only); host menu derives from the
  places leaf (single source, no More sheet, no scroll-spy);
  header/hub duplication cleaned, one gold next step per place,
  counts honest. Pinned by
  `tests/shape-s8-dashboard-places.test.ts`; see `docs/ux-ia.md`.

- Shape S7 Couple hub (2026-12-19): confirmation occasions'
  dashboard opens with the connected hub — invitation, guests &
  replies, hall & seats only when opted in, share preview,
  prepared for you — one source for counts (RSVP = catering/
  hall numbers) and share preview (same builder as the general
  link's chat preview); inline name/date edit updates invitation,
  preview and guest view together; one-tap guest view
  `/events/[id]/guest-view` is the real ceremony with the
  couple's names (seal ritual, sample-labelled, nothing recorded,
  companion absent). Pinned by `tests/shape-s7-couple-hub.test.ts`;
  see `docs/ux-ia.md`.

- Shape S6 Prepared-for-you room (2026-12-19): assistant
  proposals and automation reminders unified in one room
  `/prepared` (Waiting for you / Watching / Done), teddy-hosted,
  nothing sent/published/deleted for you; webhooks moved to
  Settings → Integrations developer corner (delivery unchanged);
  legacy /agent + /automation redirect into the room. Pinned by
  `tests/shape-s6-prepared-room.test.ts`; see `docs/ux-ia.md`.

- Shape S5 Today home (2026-12-19): signed-in /home opens with
  Today — tonight/next occasion hero, what-needs-you, and
  prepared-and-waiting reminders/approvals (read-only count, no
  sweep, nothing sent), one gold next step; catalogue left home
  for Create, business/halls/saved-templates rooms below
  occasions; signed-out home is start + sign-in, not a second
  landing (legacy anchors preserved as sign-in rows). Pinned by
  `tests/shape-s5-today.test.ts`; see `docs/ux-ia.md`.

- Shape S4 Studio as Create heart (2026-12-19): Studio step
  rhythm occasion → names → look → details → share; three-
  question newcomer entry (occasion → names → date/place
  skippable) landing in the real local draft; three named
  design directions first (Winter Arch behind more looks);
  defaults as truth chips (no hall, no meals, guests simply
  confirm; link/reply flip one dial); hand-touched settings
  survive re-picking the occasion; guest preview one tap away
  on a phone. Pinned by `tests/shape-s4-studio.test.ts`; see
  `docs/ux-ia.md`.

- Shape S3 gallery choice diet (2026-12-18): the public gallery
  (/templates) is the launch-4 invitation worlds only (wedding,
  engagement, birthday, graduation), each one working sample.
  Professional starters live behind the Organizing entrance /
  Create picker; quiet traditions stay starters in Create, not
  sold on the public wall. Persona chips, template finder,
  family shelves and the cross-persona switch left the gallery;
  legacy ?persona= doors resolve to their own world only via
  one key source (galleryKeysForPersona), so a couple path
  shows zero conference/company surfaces by construction.
  Pinned by `tests/shape-s3-gallery.test.ts`; see `docs/ux-ia.md`.

- Shape S2 landing subtraction (2026-12-18): the landing is one
  promise + one working sample invitation artefact + two
  entrances (Invitations, launch-4 emotion-first; Organizing,
  professional proof-first, no wedding imagery) + a trust row
  of three verifiable facts + quiet guest/door utilities +
  footer. Deleted/absorbed from the landing: platform arc,
  stacked doors, persona/occasion walls, agent band, organiser
  band, self-serve journey, season edition. One gold step
  (Make yours, into the Studio). Pinned by
  `tests/shape-s2-landing.test.ts`; see `docs/ux-ia.md`.

- Shape S1 nav spine (2026-12-18): signed-in navigation is one
  spine in persona words — Today, My occasions/My events,
  Create, Places & people (business only, no ghost tab for a
  couple), More — replacing My events/Templates/New event/Help.
  Templates lives inside Create as starting designs; the Studio
  (previously headerless, one inbound link) and the Assistant /
  Prepared-for-you (one inbound link each) are two taps from
  anywhere. Active destination answers where-am-I on every
  signed-in screen; guest/door stay nav-free. Pinned by
  `tests/shape-s1-nav-spine.test.ts`; see `docs/ux-ia.md`.

- MCP Phase 0 docs truth (2026-12-18): OpenAPI exclusion reasons for
  team/agent routes and `docs/agentic-tools.md` no longer claim
  default-off / documented-at-flip for `TEAM_WORKSPACES` /
  `AGENT_TOOLS` (on by default since activation); exclusion stands
  because they are account-internal, not a public client contract.
  Pinned by `tests/openapi-exclusion-truth.test.ts` against the flag
  registry. No MCP exposure, no flag flip, `tools/call` still refused.

- Proactive reminder defaults (2026-12-18): the system reminds the
  organizer from system state — five visible, pausable default
  rules seeded at account event creation (awaiting-reply draft
  approval-gated, approvals waiting, unseated confirmed, door not
  ready, capacity reached), derived by a bounded state sweep
  (migration 051). Authoring a rule by hand is the special case.
  Nothing is ever sent to guests.

- Name-system correctness (2026-12-18): a misspelled guest name is
  fixable in place (inline edit on the guests page; link, entry
  code, RSVP, seats and history untouched; audit-logged by guest
  id only). Door search (online and offline) and the seating-rules
  picker use the one Arabic folding, so فاطمه finds فاطمة, with a
  one-edit fallback at the door only when nothing matches literally
  — the human still picks, search never checks anyone in. Import
  review warns already-on-list across spelling variants and phone
  dress (warn, never merge). A second general-link reply under the
  same folded name gets a calm already-replied guard; a different
  person with the same name confirms once and registers. Agent
  duplicate detection uses the same folding. README/OpenAPI flag
  claims unified with the flag registry (automation, agent tools,
  team, link-lifetime, AI phrasing on by default); reminder
  proactivity audited in `docs/reminder-proactivity.md`.

- Studio (2026-12-17 night): /studio — pick a design, write
  your names, watch the real guest invitation change as you
  edit; entered from the templates gallery. Team working aids
  removed from the product repo; visual-baseline inventory
  corrected to the committed 48 baselines (partial, manual).
- Reimagined reference (2026-12-17 evening): both earning doors
  on the landing — Invitations and Organizing side by side;
  the gallery sells few masterpiece invitations (wedding,
  engagement, birthday, graduation; no baby on the niche
  surface, its starter keeps working) above the organizing
  shelf; the organizer home states the plan honestly (no
  payment taken today, nothing locked, no invented price).

Work in progress toward the next release; the product version is
unchanged (`3.0.0-beta.1`, single source `src/lib/version.ts`) and
no tag is created for an intermediate round — see
`docs/versioning.md`.

- Platform shape rebuilt around the plain vision in
  `docs/platform-vision.md` (Arabic first): electronic invitations
  inside one system where the organizer — couple, company,
  professional organizer or hall owner — runs occasions, halls
  and guests; templates, halls, 2D/3D hall shape and QR for the
  ushers verifying guests at the door are each one function in
  that system, every one an independent opt-in.
- The nameless teddy mascot assistant is always present and
  draggable, helping in place; he never sends anything by
  himself, never acts without the organizer's approval, and
  never blocks the door lane.
- Christmas (Winter Arch) is a seasonal template with elegant
  seasonal marketing for Christmas parties, winter weddings and
  end-of-year dinners — not a wedding-only piece.
- Wording coherence: README and platform map now describe the
  conditional guest journey (no implied seat/QR for everyone),
  the always-present mascot, and account-based authority with no
  secret link as a permission mechanism. Our development/design
  tools help us work and are not part of the product.
- Not claimed: pricing, domain, extra sign-in providers and
  external photo storage remain launch steps named honestly in
  the vision doc; no invented clients, prices or testimonials.
- Image generation removed entirely (Shady, 2026-12-17: we are
  not generating images at all). The Gemini image model has no
  free tier and no paid model is assumed, so the generation
  panel, API route and provider are gone rather than left
  refusing; invitation pictures are the host's own uploaded
  photo or the occasion picture. A guard test
  (`tests/no-image-generation.test.ts`) keeps it removed.

## [3.0.0-beta.1] - 2026-12-17 (release candidate, base `8ebb0c8`)

First consolidated product version after the last numbered round,
`v2.28` (2026-12-05). The intervening named rounds are consolidated
here rather than retroactively renumbered. This is a pre-market beta:
the tag `v3.0.0-beta.1` and its GitHub Release are created only after
final-head CI is green and live health reports the same commit.

### Added / changed since v2.28

- Account-based organizer authority, event ownership, teams,
  per-member permissions and immediate revocation are the activated
  core; new events are born owned with no management-link secret,
  while legacy events keep their migration path until saved into
  an account.
- Persona-true journeys and information architecture: one clear start
  per organizer/guest/door-team door, connected invitation editor,
  guests, seating and operations sections, and simple occasions that
  are not forced through professional hall/seating/door setup.
- Eleven occasion/world experiences, editable templates and section
  editor with real guest preview, personalized named invitations
  beside the one-link choice, separate men's/women's halls, venue
  directions, and a 2D/3D hall twin sharing one geometric truth.
- Privacy and retention enforcement: guest/client data minimization,
  log/AI redaction, erasure coverage and named retention windows.
- Deterministic agent core with owner approval, audit, idempotency,
  tenant isolation, design/venue/seating proposals, cost measurement
  and model routing; MCP create/propose contracts remain draft-only
  and unexposed. SEO/AEO/GEO discovery surfaces are in place.
- Engineering maturity and Well-Architected operations: API/auth/CSRF
  and isolation tests, polling/pool backpressure, resilience and
  tenant-fair limits, operator metrics, backup/restore proof on real
  PostgreSQL scratch data, and migrations through `047`.
- Versioning repaired: `package.json`, `package-lock.json`,
  `src/lib/version.ts`, this changelog and operator metrics now carry
  the same product version, pinned by `tests/versioning.test.ts`.
  The OpenAPI contract remains independently versioned at `1.5.0`.

### Still off / not claimed

- Pricing/access lock (pricing undecided), Better Auth social
  providers and passkeys (domain/provider setup), R2 photo storage
  (complete valid configuration and payment method required), agent
  automation and model execution (incomplete operating surface), and
  MCP exposure (transport/OAuth/executor prerequisites).
- Final-head CI/live proof for this release candidate, Shady's
  eyes/real-phone pass, and market launch remain outstanding; beta
  does not claim first-client readiness by itself.

## Docs reality refresh (2026-12-17, base `36d19ca`, CI #319)

Current-state lines refreshed to this base; migrations `000`–`045`
(next free `046`); flag inventories completed (`AGENT_AUTOMATION`
separate from `AGENT_TOOLS`, plus `PHOTO_OBJECT_STORAGE` and
`AI_ORG_QUERY_PHRASING`) — every flag still OFF, MCP still
unexposed with every `tools/call` refused, Lighthouse still a lab
measure and not load proof. Historical entries below keep their
own heads.

## Agentic rounds + screens depth + docs reality (2026-12-17, base `16e0653`, CI #317)

**Agentic layer (flag OFF)** — deny-by-default agent-tools registry
with human approval bound to exact input, tenant isolation,
idempotency, audit hashes and durable task persistence (migration
044; migrations now `000`–`045`, next free `046`); owner proposer /
approval panels and deterministic event/seating analytics behind
`AGENT_TOOLS` (exact `on` only, routes 404 while off); automation-
event catalogue. **MCP preparation, not exposure** — manifest +
pure protocol handler, no endpoint, every `tools/call` refused.
**Discovery** — SEO/AEO/GEO (canonical/hreflang/JSON-LD/robots/
sitemap), solution pages + Egyptian local occasion pages,
privacy-safe growth measurement. **Screens** — explained counters,
personalized named invitations beside the one-link choice, and
screens-depth passes (landing/dashboard/editor/invitation/door/
solutions/trust: one distinct element + one next step, 60-30-10,
44px targets, calm). **Docs** — root/docs current-state refreshed
to this base; historical entries keep their heads. All flags OFF
throughout; design verdict remains FIX-closer until Shady's phone
pass; live proof is the coordinator's merge check.

## Persona-true signed-in home (2026-12-16)

**/home follows the account** — a couple/family (wedding, engagement,
katb kitab, henna, birthday, graduation, baby shower) and a brand-new
account get the calm "Your occasions" home: no Clients/Team/Repeat
sections, no client-label editor, no organizer-profile push, no My
halls shell. An organizer/company/conference/hall account — derived
honestly from its event types plus explicit signals (typed client
label, own hall, organization name, shared team events) — keeps the
full business home unchanged. One quiet door (`?view=business` /
`?view=personal`) switches presentation for the visit; nothing is
stored, no flag flips, guest/door untouched.

## Separate halls + Lighthouse/maps (2026-12-16)

**Separate halls (men/women, E11)** — opt-in per-hall name/time/gate/
note, guest sees only their hall, door lane picker, migration 043.
OpenAPI 1.2.0 → 1.3.0 (additive `WRONG_HALL` error-code enum).
**Lighthouse CI** — independent job, accessibility/best-practices
gates (lab scores, not load proof). **Venue maps** — invitation
button opens Google Maps directions; fictional sample venues carry
no guessed Maps link. Docs refreshed to reality.

## Clarity → CSP → hardening 1–2 → R2/team/trust/worlds (2026-12-16, base `d05fcbe` recorded)

Rounds since the entry below, evidenced in-tree (no CI number is
claimed for this base here; coordinator merge + final-head CI +
live check remain the shipped proof): **Clarity** — wayfinding
frame, one gold landing CTA, CmdK on /home, per-route loading
skeletons, on-device draft persistence, door-link dead-end fix,
robots/sitemap. **CSP** — full nonce policy, script-src
strict-dynamic, no unsafe-inline/eval in production
(`tests/csp-nonce.test.ts`). **Hardening 1–2** — 110-route audit
fixes (login timing/scrypt tamper/fail-closed expiry/login-CSRF/
unbounded bodies/rate limits), pg tx release-exactly-once, pool
error handler, operation-id advisory lock, ARRIVED regressions,
offline outbox silent loss, migration checksums + migration 042,
SQLite/PG parity + xlsx bounds, backup freshness/flag readiness.
**R2** — zero-dependency SigV4 adapter behind `PHOTO_OBJECT_STORAGE`
(OFF, data-URL fallback; `docs/object-storage-r2.md` pre-flip
blockers; payment method on file is Shady's call). **Team** —
rename/transfer/delete lifecycle + per-member role UI, flag OFF
(OpenAPI team routes still absent). **Trust** — /privacy + /help,
refund principle, no invented price/contact. **Proofs** —
stranger-alone rehearsal, worlds-purity halls, template finder,
guided demo try-it, teddy AI support, 3D aisle breathing room.
All flags OFF throughout.

## Ceremony → identity → engineering → 3D/AI/permissions → big-checklist (2026-12-15/16, live at `2c5c9a6`, CI #255 recorded)

Rounds since the entries below, each live-verified at its head
(recorded in MEMORY.md; this tree is not a git checkout):
**Ceremony** `2770c90` — seal tap-to-enter wedding, 11 distinct
occasion worlds, guest jargon purged. **Ceremony2/focus** `6d77f7d`
(CI #239) — organizer front centre, core-4 first, AI strip in the
organizer journey, motion system, query explosion fixed with numbers
(approvals 5,318→≤12, invite 149→≤16). **Lifecycle+editor**
`168db9a` — post-event thank-you/keepsake, duplicate carries
ceremony, storage quota guard, numbered section editor beside live
preview, map directions use the host's link/typed query.
**Beauty** `4a9334d` — sealed vellum-veil wax-seal invitation (CI
#241 bundle red at that head, since lightened). **Identity +
Christmas + engineering** `df32cab` (CI #249) — Arch-in-the-Night
identity, Winter Arch edition, cross-account isolation proven,
guest-restore IDOR closed, guest tokens hashed in rate-limit keys,
migration 041 FK indexes, security headers/OG/skip link/door
contrast; nameless teddy mascot (welcome/empty/success only).
**Design-depth** `e54fbc1` (CI #251) — material/light depth,
Winter Arch truly deep-evergreen candlelit in the guest ceremony.
**3D/AI/permissions + identity unification** `6531c2a` (CI #253) —
eye-level 3D from door and seat, AI ask/write/do in the organizer
journey (no automatic sending), viewer-download and
removed-member permission holes closed with revocation proof (team
still flag-OFF), Christmas as an edition of one identity across
organizer home/gallery/editor/door. **Big-checklist/next** to base
`2c5c9a6` (CI #255). All flags OFF throughout; Sentry DSN, branch
protection and uptime monitor deferred by Shady until development
finishes. Still honest: design FIX-closer not PASS, twin
stylized-faithful not photo-accurate.

## Identity elevation + Christmas Edition (2026-12-15; staged then, live since — see top entry)

**Arch at Night identity layer** (`src/app/identity.css`): evergreen/foil/arch tokens light+dark, focus/selection/micro-motion refinements across landing/organizer/dashboard, reduced-motion stills all. **Christmas Edition:** landing campaign band (candlelit arch, slow snow, one CTA) + real fourth invitation design `winter-arch` selectable in catalogue/sample/creation, persisted per event; hall/seating/QR stay opt-ins. OpenAPI 1.1.0 → 1.2.0 (additive designId enum). Flags OFF; guest sees no price/lock/jargon.

## Storage quota guard L5 + lifecycle audit D2–D9 (2026-12-15; staged then, live since — see top entry)

**L5:** per-account (25 MiB) + per-event (6 MiB) stored-photo caps on host writes only (venue photo, hall photo, wedding film), env-tunable, named `STORAGE_QUOTA_EXCEEDED` 413 with calm EN/AR copy, replacing credits bytes, over-cap hosts can always shrink, guests/door untouched; operator overview gains quota posture + platform-total alert thresholds (700/900 MiB) rendered on `/operator`. **D5** expired team invites purge (bound emails with them), revoke scrubs email. **D6** occasion sample + demo dates roll by whole years, never rot into the past. **D7** photo GET immutable only for the exact `?v=` URL (bare/stale URLs revalidate). **D2** venue snapshot audited sound + pinned; **D3/D9** deadline sanity + re-date shift rules built as tested leaves (settings wiring deferred); **D8** support-contact env rule built, no invented address (surface + values deferred); **D4** retention/self-delete deferred to Shady's window decision. Flags OFF unchanged. See `docs/storage-quota-lifecycle.md`, `tests/lifecycle-ops-l5-d2-d9.test.ts`.

## Observability + occasion photography + tap-to-type edit (2026-12-15; staged then, live since — see top entry)

**Sentry/uptime (slice A):** zero-dependency, env-gated Sentry envelope sender (`src/lib/sentry.ts`) forwarding scrubbed server errors from `logError`/`onRequestError` only when `SENTRY_DSN` is set in Vercel — OFF by default, no DSN committed, tokens/PINs/phones/emails redacted, no `@sentry/nextjs` dependency. Free uptime monitor on the existing `GET /api/health` + console steps for Shady in `docs/observability-setup.md`. **Backup drill:** `npm run db:backup-drill` (scratch-only, refuses `DATABASE_URL`) proves dump→restore→verify; honest RTO/RPO in `docs/backup-drill.md`. **Occasion photography (slice C):** six own-generated photos (engagement, katb-kitab, henna, birthday, graduation, baby-shower) join `public/imagery/` by browser upload in the same commit wave; every occasion now shows its own photo on door/dashboard/invitation surfaces (no borrowed wedding room, SVG fallback underneath); provenance + SHA-256 in `docs/imagery-licences.md`. **Tap-to-type edit-in-place (slice D):** organizer/couple taps name/date/invitation words on the Settings guest preview and edits inline — single-field PATCH through the existing settings gate, same guest link updates, nothing sent, Undo re-PATCHes the previous value; venue tap opens the hall picker (a shared venue is never renamed from one event); guest screens untouched. Flags OFF unchanged; EN/AR purity kept.

## Erasure execution queue + support break-glass D8 (2026-12-15; staged then, live since — see top entry)

**Erasure execution (migration 039):** operator queue on `/operator` + `/api/operator/erasure*` — request -> review (typed reason; blockers refuse approval) -> execute (fresh step-up + ERASE confirm, one transaction, explicit owned-data-only cascade, account anonymised to a tombstone, retained passes/audit unlinked, idempotent replay, demo/foreign/unowned untouched, both audit trails, nothing sent automatically). **Support break-glass D8:** `/api/operator/support-access*` — one owned event, read-only aggregate counts, reason + step-up, 60-minute ceiling, expiry/revoke enforced at use, grant/use/revoke in operator + host-visible trails; demo/unowned refused, no impersonation. Flags OFF unchanged; guest/door see no price or lock. OpenAPI: 77 paths unchanged (operator routes excluded); error-code enum gains the six operator codes (additive, oasdiff-breaking by classification as in v1.1.0). See `docs/account-data-erasure.md`, `tests/operator-erasure-support.test.ts`.

## Perf budget gate — first-load JS per money route (2026-12-15; staged then, live since — see top entry)

**Bundle budget (GAP 3.7):** `scripts/check-bundle-budget.mjs` (`npm run check:bundle`, wired into CI after `npm run build` — workflow file lands by browser upload) measures first-load JS (gzip, page chunks + root-layout entry chunk from the build manifest, matching the `next build` First Load column within ~1 kB) for `/`, `/invite/[token]`, `/door` and `/templates/sample/[key]` against recorded budgets in `scripts/bundle-budgets.json` (baselines 130/173/134/135 kB, ~10% headroom) and fails CI on regression or a renamed route. Fixture tests prove the gate bites on a lowered budget (`tests/bundle-budget.test.ts`). CSS reported, not gated; images/fonts/lazy 3D chunks out of scope; real mid-phone feel still Shady's phone pass. See `docs/perf-budget.md`.

## OpenAPI contract v1.1.0 — additive error codes (2026-12-15)

**Additive, intentional:** link-lifetime enforcement added response error-code enum values `LINK_CLOSED` (410) and `REPLIES_CLOSED` (409). oasdiff classifies added response enum values as breaking (ERR) because exhaustive clients must handle them; this is recorded here rather than weakening the gate, and `info.version` moves 1.0.0 → 1.1.0 per the contract's SemVer rule (minor = additive). Clients switching on `code` should add both values; unknown codes must fall back to the generic error copy. **Sample honesty:** confirmation-only occasion samples (wedding included) now end on a simple confirmation card — no QR/entry-code step — matching the real no-QR journey; QR-door samples keep the entry card.

## Market-readiness round + health endpoint (2026-12-14, head `c3c0301`, CI #226; health in slice D package)

**Platform framing:** Seat Invitation is an Event Management & Operations Platform (organizer + guest + venue + operations team), serving individuals with personal occasions beside companies, organizers and venues; identity layers (account / organizer identity / occasion / ownership+permissions) separated in `docs/account-model.md`. **Operator overview:** aggregate-only platform-admin counts (demo excluded, no guest data, view audit-logged). **Self-serve journey:** publish entry, register intent preserved, create-error recovery, confirmation-only occasion calm. **Ops reliability:** door/walk-in/general-link cap and offline-sync hardening. **Occasions ×10:** annual dinner, wedding, engagement, katb kitab, henna, birthday, graduation, baby shower, standing reception, conference starters; occasion defaults confirmation-only (one link, no hall/meals/QR, all opt-in). **Account-based authority** built behind `ORGANIZER_ACCOUNT_AUTHORITY`, **OFF** shipped — no secret management link as permission mechanism when on; guest links and door credential stay. **Health:** `GET /api/health` liveness + DB boolean (200/503, short commit when well-formed, no-store, rate-limited, documented in OpenAPI; DB-down path tested). **Docs sync:** README/ARCHITECTURE/SECURITY/DEPLOYMENT/leftovers audit describe `c3c0301` reality; launch essentials separated from deferrable. All flags OFF; guest/door see no price or lock; nothing sent automatically.

## Notes Round 2 — chrome, hall identity, settings calm, loading, share sheet, demo honesty, wedding RSVP (2026-12-13; staged then, live since — see top entry)

**Persona worlds cleaned:** calm chrome tokens with premium light/dark (78 contrast pairs gated); one hall = one name = one colour identity; landing persona doors first with a labelled live-demo artefact and quiet lost-link recovery (`/invite/recover`); settings in calm chrome with four group nav, named Invitation looks (not hall names), guest preview, sticky save bar, danger zone last; creative loading "The night is being set" (tier-0 delay, pending hairline, shape-true skeletons, named progress — door stays operational); one share sheet per link role (organizer/helper/guest-private/general/door: who it is for, what it opens, who must never get it, masked secret, copy/QR/WhatsApp — host sends manually, never automatic), `/checkin` 308-redirects to `/door`; demo honesty banner with demo hall/seating locked and reset restoring the venue; wedding default is RSVP-only (one general link, no hall, no meals, QR door — seating/meals/private links remain host choices, AI creation follows the same preset). **Door proven defects fixed:** idempotency payload mismatch now 409s, offline outbox overflow is visible and never silently drops unsynced scans. Suite on the merged tree: 3,070 passed / 5 skipped (3,075 tests, 270 files), i18n 2,256 = 2,256. Access lock and Better Auth flags remain OFF; guest/door see no price or lock; no automatic sending.

## Infra + docs truth round (2026-12-13; staged then, live since — see top entry)

**PG race gate in CI:** `scripts/pg-race-booking.ts` (real-Postgres booking races the SQLite suite and pg-mem cannot prove) is wired as the CI `pg-race` job — throwaway PostgreSQL 16 TLS cluster on the runner, verified TLS stays on, no secrets — via `npm run test:pg-race`; the script now refuses any non-localhost `DATABASE_URL` (unset would silently fall back to SQLite). Workflow file lands by browser upload. **Docs synced to repo truth:** migrations `000`–`034` everywhere, suite count 3,075 tests / 270 files (full run on the Notes Round 2 merged tree, 2026-12-13), Wave 4 + Track B marked staged-not-live, `AUTH_BETTER_ENABLED` (off) documented, the stale `prisma.$transaction` comment in the booking engine corrected to the raw `pg` reality (no ORM anywhere). **Boundary checker is AST-based:** `scripts/check-feature-boundaries.mjs` parses with the TypeScript compiler API (existing devDependency, Apache-2.0) instead of regex — comments/strings can neither hide nor fake an import; R0/R7 added, inline type-only imports honoured, dead shim-registry entries fail; 11 legacy shims inventoried with owners/deletion triggers in `docs/feature-boundary-audit.md`. No behaviour change; flags remain off.

## Track B — AI boundaries row 7, OpenAPI contract, host needs, Better Auth staged (2026-12-13)

**AI consolidation (row 7):** the AI god modules are split into leaves behind a pure re-export index (every AI file ≤600 lines, pinned by test); the dead `POST /api/ai/write` route and its test are removed (zero callers). Behaviour otherwise unchanged. **OpenAPI contract v1.0.0:** OpenAPI 3.1.2 generated from the Zod schemas (`zod-openapi` 5.1.1 pinned, build-time only), committed as `docs/openapi.json`, served at `GET /api/openapi.json` (ETag + Cache-Control) and rendered read-only at `/docs` (Scalar, black+gold, Try-it OFF — credentials are bearer-equivalent and URL-visible). 75 paths / 101 operations covering every client-facing route including Wave 4 and host-needs routes; excluded with recorded reasons: demo-reset cron, entitlement/operator internals while the access lock is OFF, and the staged Better Auth handler while its flag is OFF. Request-body schemas live in `src/lib/shared/api-schemas/*` (AI chat/create in the AI schema leaf) so the spec schema is the runtime validator — same object, no mixed tree. Guest token is a credential path parameter (apiKey-in-path is invalid OpenAPI). Gate: `tests/openapi.test.ts` in the normal suite + a CI `openapi` job (regenerate+diff, Redocly lint/bundle, oasdiff breaking check; workflow file lands by browser upload). `info.contact` deliberately omitted — no address invented. **Host needs HN1 + HN3 (migration 033):** send queue replaces the flat still-waiting list — only pending guests, honest sent/opened/reminded states, every action a wa.me link the host taps and sends themselves, no automatic sending path exists — plus the night report (arrived/no-show/meals served/busiest hour, copyable summary, manual no-show follow-up). HN5 is owned by Wave 4 host-calm; HN4 was already live. **Better Auth staged (migration 034):** Better Auth 1.7.30 (MIT, exact-pinned, own DB) behind `AUTH_BETTER_ENABLED` (default OFF — zero change while off: handler and status answer 404, no social buttons render, legacy sign-in untouched). Google + Microsoft + email/password when flipped after provider setup; no auto-link by unverified email ever (`trustedProviders: []`, implicit linking disabled, password challenge instead); identity stays `host_accounts.id`; operator passkey gate refuses below 2 enrolled passkeys. Access lock flag remains OFF; guest/door see no price or lock. i18n 2,177 = 2,177.

## Wave 4 — Hall twin, wedding film + hall choice, host calm, door rush, night producer, declutter (2026-12-13, merged union; staged then, live since — see top entry)

**Hall twin fidelity:** the twin really matches the photo, see-from-your-seat, no invented dance floor. **Wedding film + choice:** the couple's one-link film (photos, royalty-free music, family RSVP) and their guided hall choice — upload their hall photo, build/describe the shape, pick a ready hall, or none — plus optional day program, countdown, and map; nothing forced. **Host calm:** exception inbox, catering freeze, versioned print pack. **Door rush recovery:** walk-ins, offline queue sync, waitlist. **Night producer:** assistant cards only when actionable, host taps only, guest ask-your-night with honest refusals. **Declutter:** each persona door is its own clean world (one gold next step, no cross-persona starters, no demo bleed), the monogram 'M' seal removed everywhere (labelled play control, diamond favicon/OG), the cabaret hall retired from offers (existing events keep working), homepage/home calm with real-count readiness. Migrations 030–032 (additive). Access lock flag remains OFF; guest/door see no price or lock. Suite on the merged tree: 2,873 passed / 5 skipped (259 files), i18n 2,150 = 2,150.

## Wave 3 — Persona front door, wedding one link, My halls, unified door (2026-12-13, head `b638e7ed`, CI #188)

**Persona front door:** four doors first on the homepage — Weddings, Halls & Parties, Conferences, Companies — each its own separated world with its own vocabulary and template gallery (hall owners to My halls); the demo invitation follows as proof. **Wedding default:** one shared link the couple sends to all guests (hall + round tables, meals, QR door); private per-guest links remain a host choice. **My halls:** versioned, owner-scoped hall assets (photo, twin, named setups, past nights; migration 028) with client labels (migration 029). **Door unified:** `/door?event=<id>` is the one door runtime; the legacy `/checkin` URL only redirects there and the old check-in page is removed. Organizer portfolio home included. Suite: 2,825 tests, CI #188 green, live-verified. Wave 4 was staged at this entry's head and is not part of its live claims (see the Wave 4 entry above).

## Wave 2 + access-control lock, flag OFF (2026-12-13)

**Guest management:** filter/search, bulk edit with undo, paste-and-organize guest lists. **Dashboard:** five-group division (Tonight · Guests & replies · Seating · Share & print · Access & setup) with need badges, plus a fixed host menu. **Access control built behind `ACCESS_LOCK_MODE`, off in production:** registration, one private draft, per-event publish pass, manual activation codes, operator step-up, grandfather-backfill tooling. No price or lock walls are live; enforcing the lock is forbidden until the backfill has run and the operator passkey gate verifies.

## Phase 4, O2 — Organizer Home: /home event list (2026-12-07)

**New route `/home` (signed-in hosts only):** Direction B event cards — name, date, venue, status chip (Upcoming / Tonight / Finished, via the existing `eventState()` helper refined by `homeEventState`), honest counts (confirmed, arrived), Open + Duplicate quick actions per card. Upcoming soonest first, past below under a heading (never a collapsed disclosure — past events are the reuse source). A slim "New event" button stays pinned at the top. **"Needs you" summary** at the top reuses the dashboard's NeedsYou pattern (each item links to its section, never a dead count), aggregated across upcoming events: approvals waiting, non-responders, numbers deadline — each item names its event and links to that event's dashboard section (`#non-responders` / `#meals`). **Data source:** `listVisibleEvents` ONLY (SQL-enforced scoped list); the demo is then dropped — it never appears in organizer history or counts. There is no secret input anywhere on this path, so `?host=` can never expand the list. **Honest counts:** loaded fresh from `eventStats` on every open (server render, `force-dynamic`, no cache); a stats read that throws leaves that card count-less (date/status only), never a stale number. **Anonymous /home:** sign-in / create-account form (same endpoints + error shapes as the dashboard's AccountPanel; registration shows the reset code once with Copy until saved; success refreshes into the list) plus the save-into-account path explained and links to New event / explore the demo — never a dead end. **Anonymous `/` unchanged.** Seatless (no-hall) events list with "No hall". **Lib:** `src/lib/organizer-home.ts` (`homeEventState`, `assembleOrganizerHome` — pure assembly, exported so tests can prove the stats-failure fallback — `getOrganizerHome`, `formatHomeNeed`). **Tests:** 15 new in `tests/organizer-home.test.ts` (state unit tests with fixed `now`, scoping with a second account's event + an event not saved into any account, reached by its secret link present, demo excluded, ordering, fresh-counts re-load after a confirm + check-in, seatless, EN/AR venue names, needs aggregation, stats-failure fallback). **Not done (later steps):** reuse actions beyond Duplicate-on-card (O3, incl. the Duplicate-gap fix), profile CRUD (O4), identity on guest surfaces (O5), screens + FDE rehearsal (O6). No link to /home from `/` or any dashboard yet — the route is reachable directly and from its own sign-in flow; navigation is a follow-up decision.

## Phase 4, O1 — Organizer profiles: migration 017 + profile API, no UI (2026-12-07)

**Migration 017 (additive only):** new `organizer_profiles` table, 1:1 with `host_accounts` (`account_id` PK + FK `ON DELETE CASCADE`); display/organization names EN + AR, logo (DB data URL), `colours_json` (one accent colour or NULL), contact, timestamps. No row auto-created, no `events` column, no backfill — missing row / NULL = "no profile yet". **API:** `src/lib/organizer-profiles.ts` (types, zod input, owner get/upsert, guest-safe `resolveOrganizerProfileForEvent` — names + accent + `hasLogo` only, never logo bytes/contact/email) + `GET`/`PUT /api/organizer/profile` (account-only, CSRF on PUT, 201 create / 200 update, POST 405). Logo capped at 400,000 chars (template photo cap precedent); EN/AR script guards (meal v2.28 precedent); corrupt stored colours read as NULL. **Audit:** profile changes write `organizer_profile_changed` with `event_id` NULL (account-level action, no event) and no values in the detail. **Backup:** `organizer_profiles` joins `BACKUP_TABLES` (19→20). **Tests:** 19 new in `tests/organizer-profile.test.ts` (fresh install + upgrade-from-000–016 with byte-identical event reads + pg-mem + validation + audit + route incl. CSRF and tenant isolation). **Not done (later steps):** no UI, no home list, no identity on guest surfaces, no accent application, no overrides — O2–O6.

## v2.28 — Engineer 1: drag + shapes + photo-hall fix + 3D detail (2026-12-05)

**Drag (item 1):** drag NEVER existed ("NO DRAG" by design) — now it does: pointer drag, 6px tap/drag threshold, live ghost, snap to 1%, overlap refused with the reason via `trySet`; nudge buttons kept. **Shapes (item 2):** round, long, **square** (4–8) and **oval** (6–10) + per-table seat counts from `TABLE_SEAT_LIMITS` (round 6–12, long 8–20, square 4–8, oval 6–10); U-shape NOT shipped (needs a dedicated U engine — future recommendation). **Photo hall (item 3):** the live vision endpoint 400'd on Shady's photo (`T-01 overlaps T-03 by 10.3% × 4.7%`) and the description path failed too (8 longs refused, "10 chairs each" bound to round). Fixed: long-grid placement (2 columns × rows, centre aisle, `MAX_LONG_TABLES` 4→8), proximity seat binding, mirror rule, footprint-aware vision placer, per-kind clamps + degenerate warning. **Deviation — long minimum is 8, not 10:** four 10-seat rows cannot fit the 100×128 plan at any width (96% of the room vs 85.5% usable) and shortening them breaks the tap-target rule; full proof in `layout.ts`. Coordinator to rule; if 10 is insisted on, the photo hall stays refused. **3D (item 4):** 2.5% row gaps (scale-aware) + chair backs, centrepieces, stage screen + podium + curtains, entrance doors + burgundy runner, hemisphere light; ~245 KB gzipped, still lazy, 2D still default. Before/after on the Meridian demo (before = exact v2.27 files from GitHub sha 973f1084). **Harness:** `--custom` walk (describe → 8 tables → drag T-03 → add a square → 9 tables) at 390+1280, EN + AR + dark, zero writes. **Companion changes needed:** `src/lib/types.ts` unions widened (applied locally, needs confirmation); `src/lib/api.ts` allowlist must sync the new/changed `validateHallSpec` messages or 400s become 500s; `src/lib/i18n.ts` (Engineer 2) must translate them + fix stale "10 to 20" / "6 to 20" limits. **Tests:** 1135 passed, 4 skipped (113 files; +38 new v2.28 tests); concurrency 24→1; verify:screens `-- --custom` PASS on the final build. **Still to verify live after the push:** vision endpoint on the real photo (expects 8 long tables), deployment SHA, anonymous `/api/events` = demo only. See REPORT.md §v2.28.

## v2.28 — Engineer 2: meal language purity, demo drift fix, sweep + companion fixes (2026-12-05)

**Meal language purity (item 5):** meal options are now script-checked at every boundary — the API (`mealOptionEnSchema` on create + PATCH, so Arabic in the English name is a 400 with a plain reason), the new-event form (`validateInputs` runs the same checks as Settings), and the client save path (already in the tree) — while guests confirming on a legacy event with Arabic already stored are not blocked. Duplicate + door views render the meal in the guest's language. **Demo drift fix (item 6):** the daily demo reset now restores the seeded meal names and clears a stuck theme override; the live demo still shows the drift (`['Meat', 'Vegetarian']` + dark-navy theme) until the first cron reset (02:00 UTC) after this deploys — not claimed healed before then. **Companion fixes:** `api.ts` allowlist synced (4 updates, 7 additions, 1 widening — without it E1's new refusal messages leak as 500s); every v2.28 message translated EN+AR including the per-table seat messages and gate prefixes that previously had NO Arabic translation; stale limits fixed (long 8–20, head 8–20); the editor's local `{en, ar}` map moved into the one dictionary (no more stale copies); square/oval kinds survive `GuestView` + the two sibling casts in `events.ts`. **Sweep (item 7):** the dashboard's stray `3 · Waiting approval` line removed (same count already lives in the "Needs you" strip as a link); "Vegetarian dish" no longer truncates at 390 (meal rows stack below `sm`); the refusal notice no longer renders twice (proven: exactly 1 visible alert in both the failing-draw and the create-time cases); `scripts/seed.ts` now seeds the v2.23 dish names. **Live vision re-check:** the 400 is gone (HTTP 200 in 7.9s on Shady's exact photo) — but Gemini counted **10** long tables, not 8 (model variance; the layout is gate-clean and the host can delete 2). **Tests:** 1143 passed, 4 skipped (116 files; +8 new: `hall-messages-v28` 3, `meal-api-guard-v28` 5); build green; concurrency 24→1; `verify:screens -- --guest --custom` PASS light + dark (dark's first run hit the known 1280 drag flake, passed on immediate re-run). See REPORT.md §v2.28.

## v2.27 — Management-link scroll race, fixed for real + favicon.ico (2026-12-05)

**Scroll race (v2.27):** CI run #61 failed the create-flow check (card y=-122.5); the v2.24 fix did not hold. Root cause, proven by instrumented repro: the click's smooth scroll-into-view of the Create button is still animating when create() runs, and its tail jumps the page to max scroll ~200ms after the commit (card y=-178.5, stays). Fix: the layout effect now pins the card instantly AND holds the pin — re-pin on any scroll that moves it out of [0, 200), a 1000ms backstop re-pin, dies on user interaction; the v2.24 next-frame smooth-restore is gone. Harness measures the settled position now (same 0 <= y < 200 bound). New `tests/created-host-link-scroll.test.ts` 14/14. **Favicon (same commit):** the run #50/#53 guest-3d 404 is finally named by the CDP watch — `/favicon.ico`; Chromium requests it on fresh contexts despite the SVG declaration. Real ICO now generated at build time (base64 in `src/lib/favicon-ico-b64.ts`, `scripts/write-favicon-ico.ts`, prebuild/predev/pretest); live /favicon.ico 200. **Tests:** 1089 passed, 4 skipped (108 files); concurrency 24→1; verify:screens exit 0 on 3 consecutive full runs. See REPORT.md §v2.27.

## v2.26 — Frontend/design round: round-up (2026-12-04)

**Round-up (v2.26):** route seam — features through zod `customVenueSchema` + `createCustomVenue` (`.refine` inverted-box hardening); 8-table halls re-proved (floor OFF → no dance floor on the guest map, floor ON → present). Six `validateHallSpec` refusal reasons translated to AR. Parse-venue "area" wart fixed (Arabic "منطقة مزاد"). **next-themes investigation settled:** chunk duplication is REAL but NOT the cause of the dark-mode symptom — the cause is SSR/hydration divergence (deduping the chunk did not fix it; toggling the theme twice did); bundler dedupe NOT shipped (~3.2 KB saved, global chunk-graph risk, fixes no symptom); `useHtmlDark` is now the only correct pattern for theme-dependent first-paint output. New `tests/theme-hydration.test.ts`. **Live on final head:** home 200, `/door` 200, anonymous `/api/events` = demo only, `/api/auth/me` = `{"signedIn":false}`, reset without auth = 401, no `doorPin` key (only the `doorPinSet: false` flag, by design). **Tests:** 1072 passed, 4 skipped (106 files); concurrency 24→1 re-proven on the pushed tree. **Known drift:** in-code v2.23/v2.24 labels don't match commit numbers — recorded, not re-labelled. **Not done (round):** `ci.yml` not pushed (local copy STALE, remote newer); `docs/reference-venues/*` binaries never pushed; hardcoded brand literals remain; `confirmBooking()` doesn't validate the meal against the menu; AUCTION crowds STAGE at 390; "Vegetarian dish" truncates in the narrow EN meal input at 390; refusal notice renders twice on the create page (pre-existing); 10-table hall legitimately drops the dance floor; door PIN still unchanged (1234, compromised). See REPORT.md §v2.26.

## v2.25 — Retired-venue refusal (2026-12-04)

**Retired venues (v2.25):** new `src/lib/retired-venues.ts` (`RETIRED_VENUE_IDS = ["summit-hall", "theatre-hall"]`) — POST `/api/events` + POST venue-layout refuse retired IDs with 400 `VALIDATION_FAILED`, route-layer only (`events.ts` untouched, so legacy events still build for duplicate/existing flows); duplicate preserves the source venue. New `tests/retired-venues-refused.test.ts` 9/9 (fail-before 4 failed / 5 passed). **Tests:** 1057 passed, 4 skipped (104 files). See REPORT.md §v2.25.

## v2.24 — Frontend/design round: visual system + removal + follow-ups (2026-12-04)

**Removal (v2.24):** cinema-rows shape (Summit Hall) + Theatre 300 removed from the options; existing cinema/theatre events keep working; remaining halls Gala 120, Cabaret 100, Garden 80, Banquet 76 + custom venue. Scope 3 from v2.23 lands here (9 dict keys removed). **Visual system:** token/theme layer as single source of truth; each venue looks distinct (per-venue tokens over black + gold); custom-venue photo readability (scrim 55–75% + backdrop-blur frosted panel + contrast check in the text zone). **Follow-ups:** F2 EntryCard AR letter-spacing fix; F9 meal wording "Meat dish"/"Vegetarian dish" ("طبق لحم"/"طبق نباتي"); F16 picker order Round, Gala, Cabaret, Garden, Banquet, My own hall + "Cairo · 120 Guests" on Round; password minimum 12 everywhere; why-lines wired; management-link scroll race fixed (root cause: `behavior: "instant"` not honoured under `scroll-behavior: smooth`); SeatMap label clipping fixed; create-flow light-mode dark-on-dark fixed (`theme.ink`); dark-mode meal/date inputs fixed via `isHtmlDark()` (SSR/hydration divergence); custom-venue features persist; generator draws `spec.screen`/`auctionArea`/`stagePosition`/`entrancePosition`; generator refusal renders in the current language. **Tests:** 1048 passed, 4 skipped (103 files). See REPORT.md §v2.24.

## v2.23 — Frontend/design round: copy rewrite (2026-12-04)

**Copy (v2.23):** every word reviewed (F1–F34). F1 home dark-mode hero cream fix; F3 "| VIP" teaching removed; F4 AR check-in = "تسجيل الحضور"; F5 single Egyptian Arabic register; F6 false "One import round is included per event" claim REMOVED; F7 why-lines under disabled buttons; F8 real WHAT/WHY/NEXT errors + HostGate actions; F12 dial zero-guest wording; F26 "Choose…" in every select; F30 home button "New event" (no "+"); F34 no English leak in AR UI; password UI corrected to 12 (server already required 12); 33 verified-dead dict keys removed; new `tests/copy-rewrite-v223.test.ts` 10/10. **Scope 3 (removal words) moved to v2.24** — pristine + all 5 patches fails `tsc` with 6 errors (4 removed keys still used by pristine components; `ui-v26.test.ts` expects the VENUE_I18N theatre entry). F9 meal wording + F16 card order were proposals only here; they landed in v2.24. **Tests:** 1028 passed, 4 skipped (99 files). See REPORT.md §v2.23.

## v2.22 — DoorView camera lifecycle fix (2026-12-04)

**Door camera (v2.22):** the /door page had the IDENTICAL black-video sequencing bug v2.18 fixed in CheckInPage — the fix never landed here. `startCamera` now stores the stream only; a `useEffect` attaches it after the `<video>` mounts and starts scanning once `play()` resolves; scan-timer cancellation on stop/unmount; double-tap guard. New `tests/door-camera.test.ts`, 7 lifecycle tests — fail-before proven (4 failed / 3 passed on the unfixed code), 7/7 after. Nothing else in DoorView changed. **Camera scan is NOT claimed verified** — Shady's real-phone test on /door is still open. **Tests:** 1018 passed, 4 skipped (98 files); CI run pending (parent checks). See REPORT.md §v2.22.

## v2.17.2 — RTL letter-spacing neutralisation (2026-12-04)

**RTL (v2.17.2):** no standalone commit — the change labelled v2.17.2 in `src/app/globals.css:197` shipped inside `fd464439` (v2.20). Letter-spacing breaks Arabic joining, so every letterspaced treatment (`.caps`, `.caps-wide`, `.eyebrow`, `.btn-gold`) is neutralised under `html[dir="rtl"]` and the eyebrow drops `text-transform` there; Latin labels keep their spacing via `dir="ltr"`. **Guest:** Arabic map labels, buttons and eyebrows render joined and readable. **Host:** the Arabic invitation reads as proper Arabic. **Shady (operator):** one CSS rule covers all letterspaced treatments, so the bug cannot come back per-component. See REPORT.md §v2.17.2.

## v2.17.1 — Scratch-password scrub from usage comments (2026-12-04)

**Scrub (v2.17.1):** a local scratch Postgres password left in usage comments, replaced with a placeholder in 5 files, one line each (`scripts/pg-proof-001.ts`, `scripts/pg-race-booking.ts`, `scripts/pg-race.ts`, `tests/booking-party-race.test.ts`, `tests/realpg-wave5.test.ts`). Localhost-only, no behavior change. **Guest / Host:** nothing changes. **Shady (operator):** no real credential left in the tree. See REPORT.md §v2.17.1.

## v2.17 — applySuggestion honest partial-success + UI error behavior (2026-12-04)

**Partial success (v2.17):** `applySuggestion` used to POST one assign per seat and never check `res.ok` — a seat taken a second earlier left a partial result with no feedback. Now every response is checked and a partial apply shows a PARTIAL notice naming seated vs failed seats (never a false success, never "Nothing was saved" when seats were seated); `guestAction` guards `res.ok` (the reminded tick moves only after confirmed success); `confirmVipAssign` / `doSwap` / `patchSettings` / `assignOne` catch offline/non-JSON failures instead of crashing. New `tests/ui-error-behavior.test.ts` 23/23 (pure + structural + route-level: 409 `SEAT_UNAVAILABLE`, 403s, 404s, 429 `RATE_LIMITED`). **Guest:** a half-seated suggestion is explained, not silent. **Host:** the dashboard stops showing ticks and successes for failed work. **Shady (operator):** night-of failures surface as visible notices instead of dead taps. See REPORT.md §v2.17.

## v2.18–v2.21 — Wave 6: camera fix, guest UI, polish, form split (2026-12-04)

**Camera (v2.18):** the check-in stream now attaches after the `<video>` mounts (useEffect) — fixes the black-video ordering bug; scan-timer cancellation; double-tap guard. 7 lifecycle tests. `jsdom@26.1.0` added so the tests run in CI. **Camera scan is NOT claimed verified** — Shady's real-phone test is still open. **Guest UI (v2.19):** decline/rejoin checks `res.ok`, shows the shared notice, never advances on failure; notice wired into the steps that never received it. 7 tests. **Polish (v2.20):** SeatMap keyboard support (Tab/Enter/Space, aria), contrast ≥3:1 in all states, RTL letter-spacing fixed. 102 tests. **Split (v2.21):** `NewEventForm.tsx` 1817 → 105 lines + 10 files, zero behavior change. 20 tests. **Tests:** 1011 passed, 4 skipped (96 files) at `a0fcacb6`; CI runs #38–#41 green. **Still open (Shady's):** screens `ci.yml` upload, CSV BOM after his Excel test, real-phone camera test, door PIN change, door-picker demo-vs-blank. See REPORT.md §v2.18–§v2.21.

## v2.16–v2.16.3 — Wave 5 hardening, part 3: atomic creation, CSV, docs (2026-12-03)

**Atomic event creation (v2.16):** custom venue → event + seats → host secret → recovery code are now ONE transaction; any failure rolls all of it back — no orphan venue, no event whose secret nobody holds. Saving into the account runs after commit, deliberately (it is optional — the management link is the real access), and a failed save now answers **201 with the event, secret, recovery code, link, `claimed:false`, and a warning**, never a bare 500. **Creation panel (v2.16.1):** the handover panel surfaces the failed-save warning in the host's language. **CSV formula injection (v2.16.2):** guest export neutralises formula-leading cells OWASP-style (single-quote prefix); `+` phone numbers preserved. **Docs (v2.16.3):** `engines` Node `>=24`; README/ARCHITECTURE/SECURITY/DEPLOYMENT describe the current state only — host accounts, async DB, migrations, backup, rate limiting are shipped, not proposals. **Tests:** 852/852 passed, 4 skipped (92 files). **Push status:** the v2.16.3 docs push was NOT performed — the GitHub write approval expired before confirmation; the docs + REPORT.md/CHANGELOG.md backfill are written locally and go up together once approved. See REPORT.md §v2.16–§v2.16.3.

## v2.15–v2.15.2 — Wave 5 hardening, part 2: booking concurrency, Referrer-Policy, log redaction (2026-12-03)

**Booking concurrency (v2.15):** same-guest holds/confirm/decline are serialised with a guest-row lock (`SELECT … FOR UPDATE`) + in-transaction re-check — decline wins by design. Proven on REAL Postgres 16.15, isolated scratch DBs (party race, hold-vs-decline, confirm-vs-decline, VIP variant, double-confirm — all pass; pre-fix the party race produced 2 winners and hold-decline left a seat HELD on a DECLINED guest). Same race shape remains in `changeSeatAndMeal` / `assignSeatToGuest` / `unassignSeat` / `swapGuestSeats` (follow-up). **Referrer-Policy (v2.15.1):** `no-referrer` on every route — the `?host=` URL is a credential and must never travel as a Referer. The full one-time link→session exchange is a design, not shipped code. **Log redaction (v2.15.2):** the logger now redacts `?host=` values and 43-char base64url tokens at the single funnel, so a future error-message interpolation can never leak a secret into logs. **Tests:** 825 passed, 4 skipped (v2.15.1). See REPORT.md §v2.15–§v2.15.2.

## v2.13–v2.14.2 — Wave 5 hardening, part 1: privacy, errors, TLS, backup, migrations, FKs (2026-12-03)

**Event-list privacy (v2.13):** `GET /api/events` is scoped in SQL — anonymous sees the demo only; an account sees the demo + its own events; secret-link events are never listed. Same rule for the door picker (`/api/checkin/events`, v2.13.5). **Errors (v2.13.1):** `handleError` allowlists known domain errors; everything else → 500 `INTERNAL_ERROR`, details only to the log. **IP trust (v2.13.2):** rate limiting trusts only Vercel-written headers; client `X-Forwarded-For` is ignored. **TLS (v2.13.3):** the Postgres pool verifies certificates by default (Neon's verify-full); proven on real local PG + TLS with a custom CA and by a live probe (a failure would 500 every DB route). **Migrations (v2.14.1):** advisory lock per migration on Postgres, `BEGIN IMMEDIATE` on SQLite — two concurrent migrates record each version exactly once. **FKs (v2.14):** migration 010 adds cross-event constraints. **Backup (v2.14.2):** all 19 product tables; dump in one transaction; restored sessions stay valid (documented DR semantics). **Tests:** 822/822 passed, 4 skipped (v2.14.2). See REPORT.md §v2.13–§v2.14.2.

## v2.12 — Architecture round Wave 3: Frontend, last build wave (2026-12-03)

**Splits (identical behavior):** `InviteFlow.tsx` 941 → 350 lines (new `invite/useInviteFlow.ts` hook, `invite-flow-logic.ts`, `ChangeStep.tsx`, `InviteFlowStates.tsx`; 12 new tests) and `Dashboard.tsx` 634 → 217 lines (new `dashboard/useDashboard.ts` hook, `DashboardHeader`, `HallMapSection`, `DashboardStates`, `dashboardDerived.ts`; 11 new tests). **Leftovers fixed:** helper placeholder no longer clips at 390px; real VIP flag (migration 007, `guests.is_vip`) — the gold crown now shows only for VIPs, not every assigned guest; og seal is a PNG (1200×630) — bytes live as base64 in `src/lib/og-seal-b64.ts` and `prebuild`/`predev` regenerate `public/og-seal.png` (binary cannot travel the snapshot-push route); dance-floor clearing survives a Settings Reset; general-link opens now count per browser (cookie) with honest copy. **Migration 008** deletes Worker D's orphan probe event by exact id (tombstone-first, 005-pattern). **Auth UI:** sessions list shows last-seen time; reset-code copy button says "Copy code". **Measured:** First Load JS shared 103 kB (dashboard 200, invite 175); R3F/three chunk confirmed still lazy (0 fetched in 18 first-load measurements); fonts `swap`, nothing render-blocking; no bundle changes (growth vs v1.3 is feature-driven). **Not done:** the one-off dark-3D console error never reproduced (flake watch, no fix claimed); `LinksPanel` waitingCount is always 0 (no code writes that status); poll re-render can detach a button mid-tap (polish candidate). **Tests:** 743/743 (75 files; was 701/701). Build green, `tsc` clean, concurrency 24→1, `verify:screens` light + dark PASS. Live: deployment READY, home/door 200, og-seal.png 200 (19,370 B — prebuild generation works on Vercel), orphan 008 → 410, VIP flag + per-browser link opens proven live on a scratch event; the proof's own scratch event needed a follow-up cleanup migration 009 (same pattern, host secret lost when the proof script died mid-run). See REPORT.md §v2.12.

## v2.11.3 — Vision model fix: gemini-3.5-flash-lite live (2026-12-03)

Shady's own Gemini key (August 2026) set on Vercel as GEMINI_API_KEY (Production, Secret; he pasted it himself in the dashboard — it never passed through chat). Two redeploy lessons: an API redeploy without `target` silently becomes preview and misses Production variables (503 NO_KEY); with `target: "production"` the key landed. Then Google's API itself returned 404: gemini-2.5-flash was retired 1 Dec 2026. Fix (one file): model → `gemini-3.5-flash-lite` (Google's listed replacement, same $0.30/$2.50 pricing), env-overridable via GEMINI_MODEL, deprecated `temperature` removed. Live proof: POST /api/venues/vision with a hall photo returned 200 with a real 7-table suggestion (positions + confidences + photo notes), model `gemini-3.5-flash-lite`. The August key is valid. Tests: vision 8/8, `tsc` clean. See REPORT.md §v2.11.3.

## v2.11.2 — Architecture round Wave 4: QA, final verification (2026-12-03)

**Verified, not built:** isolated real-Postgres proof (fresh install 16/16, upgrade 8/8, multi-process race → exactly 1 winner twice, transaction rollback/commit, BIGINT `window_start` confirmed); load test on the isolated environment, quiet machine — warm SQLite p50 12–13 / p95 44–57 ms, real local PG p50 39–72 / p95 58–86 ms (inside the v2.10 band); full live regression ~63 checks PASS; RBAC over HTTP 57/57 PASS; v2.9.1 BIGINT hotfix re-proven live (no 429 on any first attempt); `verify:screens` light + dark PASS (EN+AR, 1280+390).

**Fixed:** resend moved from the `booking` to the `authEvent` rate-limit preset (live probe proved it is credential-adjacent); check-in routes now all return the unified `{error, code}` shape — `/api/checkin`, `/api/checkin/guests`, `/api/checkin/manual`, `/api/checkin/sync`, `/api/checkin/still-outside` — with a new `EVENT_FINISHED` (409) registry code; rule contradiction is 409 `RULE_CONFLICT` (was 400); the garbled numbers-deadline sentence rewritten in clean EN + AR; rules count singular ("1 rule", "قاعدة واحدة").

**Not done (recorded):** `rate_limit_hits` drop as later migration 006 (backup/restore compat — not trivially safe); resend per-event scoping; helper placeholder clipping at 390px (pre-existing). See REPORT.md §v2.11.2.

**Tests:** 701/701 (69 files; was 685/685). Build green, `tsc` clean, concurrency 24→1.

## v2.11–v2.11.1 — Architecture round backend wave, Phase 3: host accounts + auth (2026-12-03)

Hand-rolled DB sessions (scrypt, opaque sessions, httpOnly cookie, double-submit CSRF, RBAC) — accounts OPTIONAL and ADDITIVE (secret links + recovery codes keep working after saving into an account; saving never retires the secret link). One helper per event; auto-approve-clean OFF; password reset via the no-email bridge (documented as weaker). Helper DELETE/audit now 403. Migration 001 (host_accounts, host_sessions, `events.owner_account_id` FK). Migration 005 (one-time orphan delete by exact id). Honest incident: v2.9 caused a brief LIVE outage — the limiter 429'd every auth/booking/check-in because `window_start` was INTEGER storing epoch ms (~1.8e12, past the 32-bit ceiling); Neon rejected the INSERTs while SQLite/pg-mem accepted them, so the suite could not see it. Fixed by migration 004 (BIGINT) + tests; live re-verified green. Tests 685/685. CI runs #8–#11 green. See REPORT.md §v2.11.

## v2.10–v2.10.1 — Architecture round backend wave, Phase 2: async data-layer rewrite (2026-12-03)

Full async data-layer rewrite — real `pg` Pool, AsyncLocalStorage transactions, the sync bridge DELETED; 21 floating un-awaited `.run()` calls found + a permanent guard; ~26× faster reads; concurrency 24→1 holds. CI fix (top-level await → async main in backup/restore/repair-layout scripts). Tests 651/651 at push; suite 685/685 by v2.11.1. See REPORT.md §v2.10.

## v2.9–v2.9.1 — Architecture round backend wave, Phase 1: migrations + rate limiting (2026-12-03)

Formal migrations (`schema_migrations` + SHA-256 checksum, deploy-time only; `getDb` fails fast on an unmigrated DB) + rate limiting by atomic Postgres counters on all 39 handlers (fail-closed auth/booking/checkin, fail-open read/import). Migration 004 fixed the v2.9.1 live outage (INTEGER → BIGINT `window_start`). See REPORT.md §v2.9.

## v2.8 — Architecture round Wave 2: UI/UX (2026-12-03)

**Rules engine UI:** Seating rules panel on the dashboard (count,
type chips, add/remove with add-time conflict + fit validation,
unsatisfiable-rule warnings); per-table rule verdicts in bulk seating
("Fits the rules" / "Breaks a soft rule" / "Blocked — must-apart" /
"Blocked — must sit together").

**Control dial UI:** Instant vs Approval in Settings + at creation;
approval queue workspace (bulk approve-clean, approve-all two-tap,
select + approve, filters, oldest-first, empty state); guest waiting
screen (survives reload) with approval expectation + bounded soft-hold;
auto-approve-clean (default OFF); deadline auto-decline sweep; mode
switch with pending-queue disposition.

**Door tool UI:** new `/door` PIN-gated, event-scoped view — progress
at a glance, big scan + typed-code fallback, last-scan card, search +
guest detail + manual check-in, collapsible still-outside list,
offline indicator; door setup checklist on the dashboard; two new
PIN-gated routes (`/api/checkin/guests`, `/api/checkin/manual`).

**Ticket artefact + error UI:** entry card redesigned to the fixed
hierarchy (identity → name → Table/Seat hero → meal → QR + code) with
"Find my table" (opens the map zoomed to the table); WhatsApp message
reshaped (name first, 3 lines) + per-guest og preview tags; shared
`noticeForCode` error helper adopted in Dashboard + InviteFlow +
CheckInPage; dashboard 3D viewing mode ("See the hall in 3D").

**Tests:** 625/625 (was 588/588; +37 new). Build green, `tsc` clean.
`verify:screens -- --guest` light + dark PASS (EN + AR, 1280 + 390);
supplemental door/queue/waiting/3D checks all pass. Live
verification: see REPORT.md §v2.8.

## v2.7 — Architecture round: proposals + safe fixes (2026-12-03)

**Proposals only (no code — awaiting Shady's approval):**
`~/workspace/research_notes/architecture-round-20261203/proposals/`
- `async-data-layer.md` — replace the sync pg bridge with a Next.js-native async data layer (recommendation: full rewrite, or keep-the-bridge + measure first).
- `host-accounts-auth.md` — host accounts, DB sessions (scrypt, `node:crypto`), RBAC, CSRF (recommendation: hand-rolled opaque sessions, not Better Auth, not Clerk).
- `rate-limiting.md` — distributed rate limiting via Postgres atomic counters (audit: `read` preset unused, no `auth` preset, check is 3 statements, in-memory fallback fails open).
- `migrations.md` — formal versioned migrations + `schema_migrations` (recommendation: versioned files, or harden startup migrations first).

**Safe fixes shipped:**
- Unified API error codes (`src/lib/error-codes.ts`): every error returns `{ error, code }` from one registry; `api.ts` maps BookingError + validation + rate-limit + not-found to codes. Frontend translates codes, never English strings.
- Structured JSON logging (`src/lib/logger.ts`) + audit trail (`audit_log`, `src/lib/audit.ts`, `GET /api/events/[id]/audit`) for sensitive ops.
- Backup + restore (`src/lib/backup.ts`, `npm run db:backup` / `db:restore`): logical JSON dump + checksum, restore-into-scratch verification. Tested.
- REST contract tests (`tests/api-contract.test.ts`); E2E CI (`.github/workflows/ci.yml`: test + tsc + build + concurrency on push/PR, backup/restore smoke, verify:screens weekly/manual).
- Monitoring decision recorded: Sentry Developer free tier fits on paper ($0, 1 user, 5,000 errors/mo, dropped past quota) but is NOT wired — no account/DSN exists and `@sentry/nextjs` needs approval. Built-in logging ships.
- Generator + feature APIs: curved theatre rows (12 max, 6.6% pitch — the straight 5.6% pitch fails the gate on phones, proved by probe); dance-floor centre clearing in 3-column halls (cost 2 tables in a 10-table hall, 3 in an 11–12-table hall — the bottom middle table's top edge still grazes the floor; the greedy removal is proved by the gate, and the fix offered carries the real count); table `displayName` persists through creation (proved by test); seating-rules engine (must_together / prefer_near / must_apart / vip_near_stage + evaluation warnings + must_together units in suggestions); control dial (`pick_mode` instant/approval + hold-request queue + approval endpoint); door-tool fields (approval expectation, general-link open count).
- Docs: new `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md` (this file), `DEPLOYMENT.md`; README refreshed (544 → 588 tests, CRON_SECRET set, git auto-deploy on).

**Tests:** 588/588 (was 544/544; +44 new). Build green, `tsc` clean,
concurrency 24→1. Load test (`scripts/load-test.ts`, built-in fetch
only) run against the local production build — see REPORT.md §v2.7
for the numbers. Live load/concurrency probes NOT run on production
(isolated-environment rule); live smoke was home 200 + `/api/events`
demo-only.

## v2.6.1 — Final-review QA defects (2026-12-03)

- "1 Seats" → "1 Seat" (guests page); Arabic table groups silently
  dropped → unified regex. Tests 544/544.

## v2.6 — Final review round (2026-12-02/03)

- Backend: host recovery + named helper, door readiness API
  (still-outside list, check-in events picker), guest seat/meal
  change + resend-my-link, accessibility flags, five new hall types
  (Gala, Cabaret, Theatre, Garden, Banquet), AI-vision integration
  (pluggable, honestly 503s without `GEMINI_API_KEY`), parser +
  generator room features, keep-apart rules, numbers deadline +
  freeze, house templates. Tests 506.
- UI/UX + Frontend: 3D hall view (lazy, opt-in), check-in guard,
  map zoom, Arabic font work. Tests 544/544 after the v2.6.1 fixes.

## v2.5.1 — Final fix round (2026-12-02)

- Door-PIN leak closed on all five serialisation paths; PIN hashed
  at rest; check-in PIN field fixed; suggestions place groups as one
  unit; orphans removed by exact-ID cleanup rules; CSV Answers
  column. Tests 393/393.

## v2.5 — Shady's second live-test fix round (2026-12-02)

- Big halls to 300 seats, party shortfall refusal + declared shrink,
  meals per seat, custom questions + guest notes, .ics Africa/Cairo,
  check-in refuses unconfirmed guests, door PIN, shared-DB rate
  limiting, CSV + Phone column, wa.me reminders. Tests 381/381.

## v2.4–v2.4.3 — Shady's live-test fix round (2026-12-02)

- Party-size guest flow, truthful zero line, saved halls hidden,
  deleted-event tombstones (410s), counters sum to Invited.
  Tests 304/304.

## v2.3–v2.3.1 — Custom Venue (2026-12-02)

- Free-text venue descriptions (EN/AR) → generated hall map →
  review → tap corrections → map lock after first booking; photos
  in the DB as data URLs. Tests 280/280.

## v2.2–v2.2.2 — Demo + Delete (2026-12-02)

- Demo explore mode (open to any visitor), delete event (host-gated,
  two-tap), home guidance. Tests 192/192.

## v2.1 — Live (2026-12-02)

- Postgres swap (Neon via Vercel Marketplace), live at
  https://seat-invitation.vercel.app. Tests 192/192.

## v1.5–v1.1 — Fix rounds (2026-12-01/02)

- Hall-map overlap fix, two hall shapes, secret-link host auth,
  settings UI, design + dark mode, language purity, duplicate,
  calendar language, two-tap VIP. Tests 51 → 124.
