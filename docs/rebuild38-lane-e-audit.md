# Rebuild38 Lane E — system / research / QA / art gate audit

Base: `585bfa1` (approved). Lane E owns shared design tokens, globals,
primitives, motion, docs and tests only. No page-specific lane files,
no backend, no push, no deferred-gate flip, **no PASS** — Shady's eyes
and phone are the PASS. This is the coordinator-facing inventory and
gate that page lanes (A–D) are judged against.

## Inventory (measured on the lane-e clone, 2026-12-31)

- **38 routes** (`src/app/**/page.tsx`). 31 rendered pages all carry a
  sibling `loading.tsx`; the 7 without are redirect-only legacy/bare
  doors (`/agent`, `/agent/approvals`, `/automation`, `/checkin`,
  `/events`, `/halls`, `/invite`) — now pinned by test so a rendered
  page can never silently lose its loading state.
- Root `error.tsx`, `global-error.tsx`, `not-found.tsx` exist; state
  grammar is one family (`StateNotice` empty/error/success/info/
  no-results + `ErrorNotice` what/why/next + retry, `FieldError`).
- **Words:** EN/AR dictionaries ~2,909 keys each, key parity exact
  (now test-pinned), 0 empty strings, 0 Arabic strings inside EN,
  1 Latin-only value in AR (brand/URL class). Long copy: 126 EN /
  67 AR values >120 chars — page lanes must prove these at 390px,
  not truncate meaning. Average value 38.6 (EN) / 32.3 (AR) chars.
- **CSS system:** exactly 3 layers — `tokens.css` 889 lines,
  `globals.css` 3,429, `identity.css` 1,227 (+ Lane E safeguards).
  375 classes defined in the 3 layers; ~90 not literally referenced
  in TSX (dynamic/template class names explain part; named dead debt
  like `.ds-hero-panel`, `.host-masthead` remains until its pinning
  tests retire with their surfaces — delete/merge before adding).
- **Clutter / fake / error metrics (static signals, src excl. fonts):**
  inline `style={{` 865 in 163 files (top: WeddingFilmSection 31,
  WeddingCeremony 25, SeatMapChrome 22) — the #1 system leak: art
  values living outside tokens. Hardcoded hex 991, but 548 of them
  are legitimately in `tokens.css` + `design-tokens.ts`; the rest
  concentrate in hall-identity (77), occasion-worlds (55),
  agent-design (42) — world art, judged per world, not chrome.
  `!important` 26 (18 in PrintSection — print is its own medium).
  TODO/FIXME 20 in 9 files. Sample/demo words 1,000 in 241 files —
  trial content must stay labelled sample, never read as real proof.
  Internal-leak phrases ("no QR" class) 34 in 22 files, mostly
  persona-defaults logic + EntryCard comments; guest-visible copy
  must never expose internal feature state (art gate below).
  `aria-label` 349 in 155 files; `alt=""` 12 (decorative, verify per
  image); `<div onClick>` 5 in 4 files — semantic-button debt for
  owning lanes. Hardcoded ms 104 (invite motion modules own most);
  `transition: all` 0; `outline: none` 1 (`#main-content:focus`,
  skip-link target, correct). Opacity ≤0.6: 10 — never text ink.
- **Largest TSX** (clean-code debt, owning lanes): InvitationEditor
  28.7k, SettingsForm 28.1k, SeatMapTables 27.8k, WeddingCeremony
  26.2k, OccasionCeremony 25.5k bytes. Files >600 lines / functions
  >100 remain a FIX criterion, not a Lane E rewrite.
- **Tests:** 756 test files. Axe is manual-local, not CI-wired
  (known, workflow-permission held) — do not claim CI a11y proof.

## Research accounting (study, never copy)

- Design-system/a11y best practice (WCAG 2.2 AA): semantic HTML
  first, visible `:focus-visible` on every control, contrast ≥4.5:1
  text / ≥3:1 UI, `prefers-reduced-motion` respected, tokens encode
  guardrails (focus, target ≥44px, on-* pairs), component contracts
  + tests so accessibility survives a rebrand. Radix/React Aria/
  Headless UI are the studied primitive patterns — **not adopted**:
  our primitives already carry the contracts, a new dependency is a
  layer without need (simplify-first). shadcn-as-identity stays
  rejected. Sources: studio.am accessible-redesign checklist,
  blanche.agency tokens/testing/governance, skillmd UI/UX architect.
- Invitation/RSVP platforms (WithJoy, Paperless Post, Zola studied
  via 2026 guides): welcome → identification without login →
  empathetic attendance toggle → conditional fields only after
  "yes" → confirmation restating date/place/deadline; RSVP completable
  in ~90 seconds; one clear next step, CTA never buried. Our
  persona-true defaults already encode this; the gap to prove is
  measured journey time/steps, hence the harness below. No
  competitor copy, layout or claims adopted; their reminder cadence
  does **not** transfer (no automatic sending, ever).
- QA harness practice (Playwright + axe-core): axe catches ~30–50%
  of WCAG — keyboard/focus-order/manual checks still required;
  visual baselines need pinned viewport, frozen animation, masks,
  same-OS rendering, tight diff ratio; fail on new violations,
  burn down a named baseline. We already own `@axe-core/playwright`
  and `scripts/verify-screens.ts`; Lane E adds journey scoring, not
  a second screenshot system.
- Libraries: **adopt none this lane.** Motion (`motion` pkg),
  lucide, dnd-kit, three already present; a token/motion library
  (Style Dictionary class) stays rejected — CSS tokens, one platform.

## Design / motion / control system gaps

1. **Stacking was magic numbers** (40/59/60/61/65/70/100 across rule
   layers) → **fixed this lane**: `--z-sticky/overlay/panel/
   panel-raised/nav-mobile/menu/skip` in tokens, exact values
   preserved, test forbids magic z ≥40 in rule layers. Local art
   layers 0–4 inside a positioned parent stay local by design.
2. **Forced-colors / reduced-transparency** covered focus + a few
   surfaces, not the state grammar → **fixed**: state notices,
   field errors and focus ring survive forced-colors; long
   host-typed words wrap (`overflow-wrap: anywhere`) instead of
   blowing out a 390px card.
3. **Inline-style leak (865)** and hardcoded-ms in invite motion
   modules: owning lanes migrate art values to tokens/world modules;
   Lane E gate = count must fall per round, never rise.
4. **Dead CSS (~90 classes)**: delete with their pinning tests,
   selector-level, live rules untouched — scheduled, not hidden.
5. **Control contract** is strong (44px touch, 56px door, disabled
   grammar, focus ring token) — `--target-min` alias added so new
   primitives name the contract, not the number.
6. Motion scale is one system (120/200/280/180/900 cap, reduced
   collapse to 120ms crossfade, final state default). Gap: invite
   ceremony modules carry own ms values — world art may keep its
   ritual timing only if reduced-motion end states are identical
   and proven by screenshot pair.

## Journey measurement harness

`scripts/journey-measure.mjs` — pure scoring unit-tested in
`tests/rebuild38-lane-e-system.test.ts`; live mode is read-only
navigation (never sends/submits) against `BASE_URL`, 390px viewport,
reporting steps, wall ms, console/page errors, horizontal overflow.
Journeys: stranger→template, stranger→sample, guest recover,
organizer home, door entry, pricing truth. Budgets: ≤2–3 steps,
≤6–8s cold navigation budget, 0 errors, 0 overflow. A budget breach
is a named FIX for the owning lane — the harness never prints PASS
for the product; it prints measurements.

## Art gate (every lane, every surface — FIX/REJECT if failed)

- Research first for that exact surface; Waheed visible: emotion
  before features, measured 60-30-10 per persona world, one distinct
  element + one next step per screen, choice diet, calm real imagery.
- Persona worlds fully separated, zero clutter, no demo bleed, no
  internal-state copy ("no QR" class), trial content labelled sample.
- EN English only / AR Arabic only (toggle, WhatsApp, codes, URLs,
  numbers, host-typed data excepted); RTL mirrors, Arabic tracking 0.
- States complete: loading shaped like content, empty, error
  (what/why/next + retry), success, disabled, focus-visible,
  reduced-motion final state, forced-colors legible.
- Proof: targeted tests + tsc + screenshots 390/1280 EN+AR
  light+dark read by the engineer; counts reconciled by hand.
  Green tests alone are never done; pushed + final-head CI literal
  Success + live-verified is done, and that is the coordinator's
  union step, not this lane.

## NOT done (named, owned elsewhere)

Page-specific art/copy fixes (lanes A–D), inline-style migration,
dead-CSS deletion with pinning tests, `<div onClick>` semantics,
axe CI wiring (workflow permission), live journey run + screenshots
against a running build (coordinator union), push/CI/live (standing
authorization, coordinator), every deferred gate (pricing, lock,
providers, MCP, model execution, email/webhook keys) untouched.
