# Workflow — how work moves here

One board, no randomness. The project board is the single source
of truth: no card, no work; one active card per owner; lanes in
parallel, files never shared between owners in the same round.

## Every slice, in order

1. **Spec first.** Requirement card: persona, outcome, verifiable
   behaviour, non-goals, proof defined before code. Case-dependent
   behaviour is an organizer choice with a persona-true default,
   never a question parked on Shady.
2. **Research before building.** How the best specialist platforms
   do this exact surface (study, never copy); proven open-source
   patterns checked for licence + fit before adopting; Waheed
   checks named per screen (emotion first, measured 60-30-10, one
   distinct element + one next step, choice diet, calm real).
   Screens imagined before major UI code.
3. **Delete/merge before adding.** One simple way per job; a new
   layer must beat deleting instead. Flexibility means the
   capability exists as a choice, not that every path shows at once.
4. **Fail-first tests.** Bug fixes and critical paths (auth,
   tenant isolation, permissions, booking concurrency, door/
   offline, agent approvals) start red. Characterisation test
   before refactoring what already works. Never weaken a test to
   green CI — judge defect vs outdated constraint first.
5. **Thin real slice, then verify.** Real data, phone width,
   EN + AR, light + dark, screenshots read with eyes, axe on
   named surfaces, bundle zero raise. Green tests alone are
   never "done".
6. **Done = pushed + final-head CI literal success + live
   verified** (`/api/health` same commit, EN/AR on the live
   site). The coordinator reads CI itself — Shady never learns
   a result first. Docs update in the same package; status docs
   point at board + CI + health, never a copied head.
7. **Error learning.** Every error: F-code, root cause in detail,
   who detected it, why checks missed it, regression/process
   proof, prevention carried into the next brief. A repeat is a
   harness defect, fixed in the template/gate, not just the slice.
8. **Honest accounting.** NOT-done list on every report; shared
   resources credited only for what actually helped; deferred
   gates (pricing, lock, providers, MCP, model execution) never
   flip without their operating requirements verified.

## Motion + states grammar (summary; tokens are the source)

Purposeful only: feedback, spatial relationship, state change,
attention once. Durations/easing are tokens (`--motion-*`,
`--ease-*` in `src/app/tokens.css`); no hardcoded ms in the
identity layer. Transform/opacity only; entrances decelerate,
exits faster; staged moments cap at 900ms, skippable, never
blocking input; first paint is still (pop/shake are change-only).
Reduced motion collapses every duration token (legacy `--ds-dur*`
included) and final states are the default styles, so meaning
never depends on animation. States share one shape: loading
tiers + shape-true skeletons (`shared/loading.tsx`), plain
empty/error/success/info (`shared/state-notice.tsx`), teaching
empty with a worked example where it earns its place. Icon +
word always; colour never alone; error = what/why/next + retry
in place, input preserved.

## Never ship — evidence-based annoyances (acceptance checklist)

Research basis (studied, never copied): NN/g most-hated techniques
(modal popups ~6/7 dislike, autoplay beside them; asking too much
too soon destroys trust), Better Ads Standards (>150k consumers:
popup/autoplay-with-sound below standard), Google intrusive-
interstitial + Core Web Vitals (LCP ≤2.5s, INP ≤200ms, CLS ≤0.1
at p75), WCAG contrast/targets. Every surface is checked against
this list before "done"; a hit is FIX/REJECT, not a taste debate.

- [ ] **No popup/interstitial on arrival** — no modal, doorslam,
  exit-intent, spin-wheel, auto-opening chat, notification nag.
  Ask only after value is shown; legal consent is the exception.
- [ ] **No layout shift (CLS)** — reserve space for images, fonts,
  banners, skeletons shape-true to content; nothing shoves text
  or a CTA away from the finger. Target CLS ≤0.1.
- [ ] **Fast or honestly loading** — LCP ≤2.5s, INP ≤200ms;
  <200ms waits show nothing, longer waits show named progress,
  never a fake percent, never a dead button.
- [ ] **One clear CTA** — one distinct element + one next step per
  screen (Waheed); CTA says what happens; no competing gold.
- [ ] **No form loss** — input preserved on error/back/reload
  where promised; errors inline beside the field: what/why/next
  + retry in place; never clear a form to report a failure.
- [ ] **Targets ≥44px** (door 56px), spacing against mis-taps;
  hover never the only path; keyboard + focus visible always.
- [ ] **Contrast ≥4.5:1** normal text, both themes, EN + AR;
  state = icon + word, never colour alone.
- [ ] **No forced signup / login wall** before value: explore,
  preview and guest journeys work account-free; ask at save/
  publish, explain why in one line.
- [ ] **No dark patterns** — no fake urgency/scarcity/countdown
  resets, confirm-shaming, hidden costs, preselected consent,
  disguised ads/links, hard-to-cancel anything.
- [ ] **No autoplay / scroll hijack** — no sound or motion the
  user did not start, no scroll-jacking, back-button and history
  behave natively, carousels never move under a finger.
- [ ] **No dead ends** — every empty/error/404 state names what
  happened and offers the one next action; broken links are
  defects, caught before Shady or a guest finds them.
- [ ] **No ghost copy** — no internal feature state in guest copy
  ("no QR", flag names), no invented clients/testimonials/
  prices, no stale status in docs (board + CI + health instead).
- [ ] **Error always has recovery** — retry, undo, or a human
  path; silent failure (empty list for a failed load, "saved"
  that did not save) is a release blocker.
- [ ] **Motion with a job** — purposeful tokens only, first paint
  still, reduced-motion final states identical, nothing loops
  for attention except ambient identity the user can ignore.

Positive pattern to copy instead: calm first screen answering
"whose night / what needs me" in <3s, real imagery, generous
white space, plain words, instant feedback on every tap, and
progress the user can trust because it is real.

### Lane E audit adopted (2026-12-30, primitives in shared/)

- [ ] **Field errors at the field** — `shared/field-error.tsx`
  (`fieldErrorProps` aria-invalid/describedby + `FieldError` +
  focused `ErrorSummary` linking fields); instruction copy,
  values preserved. Top-only ErrorNotice is for whole-operation
  failures. Adoption per form is the owning lane's card.
- [ ] **Skeleton = content shape** — `RouteSkeleton` variants now
  include studio/pricing/events/invite/door; frame-only arch
  card is the anti-pattern. Delayed so fast loads flash nothing;
  mounting `loading.tsx` per route is the owning lane's card.
- [ ] **Small text carries meaning at token colour** — `.meta-text`
  13px `--chrome-ink-2`; no opacity-as-colour on consequence
  text; 11px only non-essential badges with sr-only twin.
  Sweeping existing text-xs/opacity uses is per-lane adoption.
- [ ] **Disabled says why** — `DisabledReason` adjacent in-language;
  prefer enabled+explain for validation (GOV.UK); disabled only
  in-flight/impossible. Sampling live primaries still owed.
- [ ] **Sound is opt-in** — no music on envelope tap without
  sealed-face warning (Lane C decision); **16px field text**
  (iOS zoom), autocomplete/type/inputMode sweep, saved-state
  line, "opens in…" suffixes, show-password: owning lanes.
