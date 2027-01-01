# Design — Arch, Night & the Real Room

**Current state (Unreleased on `3.0.0-beta.1`):** two public
entrances (celebrating / organizing), one Create door into Studio,
four occasion rooms, four distinct launch templates, public
`/ar` + `/en` URLs with Arabic default, solution + Egyptian local
occasion pages, explained counters, personalized named invitations
beside the one-link choice, one vivid landing step, per-route loading
skeletons, worlds-purity halls, guided demo, nameless teddy assistant,
and one
identity system across every platform page — cloud/sky light,
deep-night dark, vivid `#C8F542` pill primary in both themes,
Montserrat (Latin) + Cairo (Arabic), arch mark, one
header/footer/shell grammar (`src/app/tokens.css` +
`globals.css` + `identity.css`: tokens, base+components, identity
refinements — one definition site per shared primitive).
Invitation templates are NOT bound to that identity: each is its
own world. The Winter Arch (Christmas) look is a seasonal edition
of the wedding world, not core chrome. Launch occasions are
wedding, engagement, birthday and graduation only; the wider
ceremony catalogue is architecture the system supports later,
each world its own shape,
imagery and ritual; the wedding opens with a couple-initials
envelope seal tapped to enter (the brand monogram seal stays
removed). The little teddy mascot is deliberately nameless and
is always-present and draggable, never the formal face of a
wedding invitation. Honest verdict:
FIX-closer, not PASS — Shady's phone pass is the design PASS, and
green tests alone never close a surface (research → Waheed theory →
screens → before/after his eyes judge). The design-lead record
below (base `71e86ed`) is kept as history; where it conflicts with
this header, the header and the code win.

**Coherence36 (2026-12-31, live `37aed514f88b`):** one template
catalogue and one invitation depiction (`TemplateWorldPreview`)
across landing, gallery, solutions and sample — the first
invitation a stranger meets is the same names/date/venue/world
everywhere it appears, and the sample opens the real ceremony.
Occasion-true defaults, unified public chrome (one header/footer,
named back navigation, current-page marking), one vivid primary
per surface. Shady's verdict on that live state: rejected —
scattered/inconsistent, no patchwork; the whole-frontend
review-and-fix round is the current work, verdict still his eyes
and phone, never PASS on tests.

## Design40 system map — one shape system for the whole platform

Local package at base `1ed8542`, NO push; Shady's before/after eyes
remain the PASS. This section is the contract every lane builds on:
details below are justified by the whole map, never by one page.
Where older sections below conflict with this map, this map wins
for platform chrome; invitation template worlds keep their own art.

### Persona — who each shape serves
- **Stranger / couple:** understands the offer in seconds, sees a real
  invitation, starts without an account wall; wedding default is one
  link for all guests, invitation + RSVP, no hall/QR forced.
- **Organizer / company / venue:** account-based, returns to all their
  occasions, reuses identity/templates/venues; professional power
  (guests, seats, meals, team, door) appears only when enabled by data.
- **Guest:** one link, no app/account/price/lock; the invitation owns
  the screen, reply reachable in the first opened screen.
- **Door team:** one-handed, sunlight, offline-honest verdicts;
  targets >= 56px, verdict by shape + word + colour, never colour alone.
- **Team member:** own account, per-member permissions set by the
  organizer; no secret organizer link in any form.
- **Operator (ours):** counts-only verdict + exception rows; never
  customer names/content, never a second visual language.

### Journey — one connected picture
Choose template -> edit with live preview -> publish/share -> guests
reply -> organizer manages (Guests & replies / Invitation / Night) ->
door admits -> report. Every surface answers: where am I (56px header
grammar), what is true now (one verdict), what next (one primary).
Public nav row, studio step row and organizer app-bar are variants of
the same 56px geometry; studio has no bottom bar; door has no header;
**Night absent when door is off** — no ghost tab, step or disabled
teaser anywhere (capability branches on data, never on type label).

### Data — four separations, capability by data
Account/login, organizer-or-institution identity, occasion identity
and its owners, and event ownership + managers' permissions stay
separate in every design. Hall/seating/meals/QR/music/photos are
independent opt-ins: venue set = hall view, venue + tables = seat
picking, meal list non-empty = meals, door mode = door shape; off
leaves no ghost step. Counters always carry units (people !=
invitations != seats), never show zero segments, and the verdict is
stated once, never contradicted below it. Guest data is minimum
necessary, isolated per account, never in AI prompts, never auto-sent:
every send is exact-text approved by the organizer.

### State — one grammar everywhere
Empty teaches + first action; no-results says why + how to widen;
loading is skeleton in final geometry; error says what/why/next with
retry in place; success confirms in place; disabled is a named
readable pair plus the reason beside it, never opacity. Waiting,
duplicate, wrong-hall and offline-queued door states differ in shape
and word at arm's length. Sheets edit, pages read/decide; rows are
repeated things, cards are summaries only (one per section).

### Closed sets (tokens.css is the single source)
- Radii exactly {12 nested, 14 control, 20 card, 24 sheet, 999
  pill/chip/button, arch `999px 999px 20px 20px`}. Arch is reserved
  ONLY for the invitation/media focal object — never nav, cards,
  bands or buttons — so the brand gesture stays a gesture.
- Type exactly 44 display / 28 title / 20 heading / 16 body / 14
  small / 12 caption (AR display 40, AR body 17, Arabic tracking 0,
  leading body 1.55 EN / 1.75 AR). Display fonts are for emotion and
  names inside template worlds; facts always use the readable UI face.
- Three elevations: E0 ground, E1 card = surface + 1px line, no
  shadow, E2 floating = `0 24px 48px -24px` (light ink / dark black).
  Border OR shadow OR ground shift — never two on one element.
- Colour measured 60-30-10 with vivid `#C8F542` at **<=5%** of pixels
  platform-wide and **one primary** per screen (plus selected nav
  label); ground cloud `#F2F7FC` light / night `#0B1740` dark, ink
  navy, sky only inside the bounded hero scene, gold only on the
  couple's seal inside invitation art. Contrast >= 4.5:1 both themes.
- Geometry: gutter 20 mobile / 24 desktop, shell max 1120 marketing /
  720 reading / 430 studio canvas; spacing 4/8/12/16/24/32/48/64/96;
  header 56, buttons two shapes only (filled pill 52 primary, outline
  pill 48 secondary, text-link tertiary in prose), rows 56 / 64
  two-line (44 compact operator/door list), sticky bar <= 64 total,
  field 48 high / 16px type / radius 14, touch floor 44 (door 56),
  motion 120-260ms transform/opacity only, reduced-motion = same end
  state instantly. Teddy docks in a reserved corner with safe-area;
  layout reserves it, so it never occludes canvas, rows or the primary.

### Primitives contract (other lanes: use, never re-state)
`src/components/shared/system.tsx` — `PageShell`, `AppHeader`,
`PrimaryAction`, `SecondaryAction`, `ListRow`, `VerdictBlock`,
`StickyActionBar`, `SheetShell` — over `.sys-*` classes in
globals.css, plus existing `StateNotice` / `ErrorNotice` / `BackLink`
/ `PageIntro` speaking the same grammar. A bare primitive is finished:
call sites add only layout (margin/width), never padding, radius,
font-size, shadow or opacity. **btn-primary is a deprecated alias** of
`.btn-primary` (one rule, vivid pill — the name lies, gold never
fills chrome); `.card`, `.btn-secondary`, `.btn-secondary`
and `.field` are likewise deprecated aliases resolving into
the closed set. New code uses the true names; surface lanes delete
alias call sites as they touch pages, and union deletes the aliases
when the count reaches zero. Legacy token generations
(`--ds-*`, `--shape-*`, `--screen-*`, `--frame-*`, `--depth-*`,
`--scene-*`, `--xmas-*`) resolve into the closed sets above where
they name chrome geometry; they are migration debt with an owner per
surface, not a vocabulary for new work. Dead generations with no
consumers (`--figma-*` and friends) are deleted in this package.

### Impossible / problem states — root cause + options
1. **Deleting every legacy generation inside the SYSTEM lane alone is
   impossible without breaking other lanes.** Root cause: 408 tokens /
   609 definitions are consumed by surface files this lane does not
   own (chrome tokens ~735 uses, scene ~210, ds ~106; btn-primary 190
   mentions in 76 files), invitation worlds own their art, and
   `src/lib/design-tokens.ts` mirrors the colour scales. Options:
   (a) big-bang rewrite of all files — rejected, parallel-lane
   collision and ownership breach; (b) a tenth alias layer — rejected,
   that is the ruin mechanism; (c) chosen: canonical closed sets,
   delete dead generations, re-point every legacy chrome token/class
   INTO the closed set in owned files, name remaining call-site debt
   per lane, gate at union on zero alias uses before deleting aliases.
2. **One primary / vivid <=5% cannot be enforced by CSS alone, and a
   full-width 52px primary at 390px is mathematically 5.5% of the
   viewport before any other vivid pixel.** Root cause: count and
   pixel area are content properties, and button height x full width
   exceeds the budget. Options: (a) measure vivid over the whole
   document — rejected, first screen is what the eye judges;
   (b) shrink primary height — rejected, 52 is the touch/emotion
   size; (c) chosen: primary auto-width capped at 288px in the
   primitive (door verdict + guest sticky reply are named
   exceptions), vivid banned outside the primary, screenshot gate
   measures placements + area per surface; a DOM lint is the
   follow-up if a lane reintroduces a second vivid fill.
3. **Type cap 44 vs huge hero type and invitation names.** Root cause:
   emotion type and fact type were one scale. Chosen: 44 caps platform
   chrome; template worlds own display type for names; the landing
   scene display token is named public-lane debt — shrink it into the
   bounded hero or justify it there, never leak it into chrome.
4. **Arch everywhere vs arch as brand gesture.** Chosen: arch only
   the invitation object; existing arch nav/cards/loading migrate in
   their lanes, loading arch stays because it depicts the invitation.
5. **Teddy always-present vs never occluding.** Root cause: overlay
   without reserved space. Chosen: reserved dock + content padding,
   hidden on ceremony/door and during studio editing steps; nudging
   per page is banned.
6. **Reply in first screen + short document vs host-added sections.**
   Root cause: opt-in content has no length budget. Chosen: absent
   when off, sticky reply, chapters in priority order; the <=2700px
   budget is a fixture gate for default worlds, not a cap that deletes
   host content — if a host adds everything, reachability still holds.
7. **Offline door truth.** A queued scan is not an admitted guest:
   state says saved-on-this-phone with count, sync is idempotent, and
   duplicate/wrong-hall verdicts keep their own shapes. Never fake
   server truth to make the screen calm.
8. **Dark mode vs material-exact worlds.** Chrome dark is the same
   room at night (same shapes/spacing, night ground); invitation
   worlds keep their material in both modes. One derivation rule per
   territory, stated here so lanes stop re-deciding it per page.
9. **Deferred gates stay deferred.** Pricing amounts, payment number,
   domain/email sender, access lock, providers, MCP/model execution:
   the system renders their honest states (e.g. pricing honesty card)
   and invents no numbers, senders or activation.

**Invite35 invitation worlds (2026-12-30):** templates are
distinct creative worlds; platform identity governs chrome
only — sticky RSVP bar, entry ticket, states, ask and the
general-link reply form speak one chrome grammar (chrome
card/input, vivid primary, selected = ink + vivid tint, no
opacity-as-ink). Wedding worlds: Linen Letter, Night of the
Kosha, Dusk Bank, Winter Arch edition; launch occasions:
Rose Garden, Party Poster, Violet Academic — material-exact
in both modes, while light wedding designs follow the
viewer's dark derivation on guest, studio and sample alike.
Fonts are self-hosted OFL WOFF2, deduplicated flat under
`public/fonts/` and carried as base64 text in
`src/lib/fonts/` (materialised by
`scripts/write-invite-fonts.ts`). Wedding worlds are
labelled The Linen Letter رسالة الكتّان (`arch-ivory`), Night
of the Kosha ليلة الكوشة (`garden-dusk`), The Dusk Bank
ضفّة المغرب (`quiet-line`); Winter Arch (`winter-arch`) stays
the seasonal edition. designIds are unchanged — labels only,
mapping in `occasion-defaults.ts` (`WEDDING_WORLD_LABELS`) and
i18n `designArchIvory/GardenDusk/QuietLine`. Template
versioning: no per-template version field exists; the design
document carries `v: 1` and the film carries `designId`, so a
sent invitation keeps its stored design until the host
switches (switch preserves all host content). Honest limit:
restyling a world's art under the same designId would reach
already-sent invitations — a future art revision that must not
touch them needs a new designId or a version field then; no
migration was made. Chapters are named افتحوا الليلة · إحنا ·
الليلة ماشية إزاي · مكانكم · قولولنا جايين؟ (Open the night ·
Us · How the night goes · Your place · Tell us — are you
coming?), keys `chapterOpen/Us/Flow/Place/Reply`; existing
heading keys speak the same names. Host sections (story,
families, dress, doors, parking, children, gifts) reach every
occasion through the ceremony feed — adding is the opt-in,
off/absent leaves no ghost, `showInCeremony=false` hides all.
Studio preview = published renderer with the viewer's dark
derivation; a studio draft has no venue, so place truth is the
host's map words, as published.

**Design32 bold celebration landing (2026-12-30, approved
proposal `design-bold-proposal-20261230`):** the public landing
is one immersive scene panel — day sky in light, deep night in
dark, same `--scene-*` semantic tokens (landing scope only;
chrome/world tokens untouched) — with huge bold+thin
display type (Montserrat/Cairo, Arabic tracking 0), the sealed
sample invitation centre-stage in a glowing arch portal, hall
map / door ticket / RSVP + seat chips floating tilted in depth
(decorative, aria-hidden; sample numbers labelled sample), one
vivid lime accent (`--vivid`) carrying the one primary step and
measured proof highlights, and bento proof where tile size =
hierarchy (84 confirmed sample / hall-from-photo / sealed by
the couple / first-link-to-last-guest / 0 automatic sends).
Gold lives only on the seal inside the paper. Header on the
scene carries worlds nav; persona doors stay below the panel in
their own worlds. Measured AA pairs are recorded beside the
tokens in `tokens.css` and gated by
`tests/design32-celebration-landing.test.ts`. The timid
Design29 framed-night scene rules and Detail30 mobile scene
overrides were deleted, replaced by the one Design32 section at
the end of `globals.css`.

**Token tiers + three layers (S-A, 2026-12-20):** exactly three
CSS layers — `src/app/tokens.css` (single token source, imported
first: Tier 1 primitives 12-step scales/foil/brand anchors owned
by `src/lib/design-tokens.ts`; Tier 2 semantic chrome roles +
contrast pairs >= 4.5:1 gated in CI; Tier 3 component
`--card-*`/`--cta-*`, one card, one CTA), `src/app/globals.css`
(base+components; the former night/design/frame/screens/shape
patch layers merged verbatim in cascade order, section banners
keep them findable), `src/app/identity.css` (per-world identity,
loads last). Rule layers define no variables and carry no raw
hex (pinned by `tests/shape-sa-tokens.test.ts`). Cohesion
cleanup 2026-12-22 deleted the orphan rules those layers still
carried for removed surfaces (globals 3,078 → 2,835 lines,
identity 1,073 → 1,057; 57 + 7 dead classes, 4 orphan
keyframes) — selector-level pruning, live rules untouched,
`:not()`-only references simplified away. Classes still named
by tests but by no component (e.g. `.ds-hero-panel`,
`.host-masthead`, `.night-viz-centre`) remain until their
pinning tests are retired with their surfaces; they are named
remaining debt, not a system.

**Per-world palettes (harmony, gold not a prison):** every world
declares measured 60-30-10 in tokens.css as
`[data-palette="<world>"]` — `--world-60` ground, `--world-30`
ink/support, `--world-10` accent (the one CTA/seal/next step),
plus muted/soft/on-accent; all semantic pairs AA >= 4.5:1,
drift-tested against `src/lib/shared/occasion-worlds.ts`.
Wedding/graduation carry restrained gold, engagement copper,
birthday terracotta, katb-kitab sage-brass, baby-shower sage,
conference steel, organizer calm paper + bronze, door night +
candle. Gold is ONE accent where persona-true, never the system.

**Visual-system tokens (2026-12-22 spec §2–§8, slice C):** layers
stay exactly three (tokens / globals / identity); the gaps S-A left
are now tokens in `tokens.css`, gated by
`tests/visual-system-tokens.test.ts`. Budgets are tokens, not vibes:
`--budget-ground` 60% / `--budget-structure` 30% /
`--budget-accent` 10% (guest/public ceiling) /
`--budget-accent-ops` 5% (product/ops) / `--budget-brass` 3%.
Brass is a rationed material (hairlines, seal edge, arch keyline,
initials, stamp ink): `--brass` `#a97c2f` decorative/graphic only,
`--brass-ink` `#7a5a12` the text-safe brass, `--brass-graphic`
`#c9a227`, `--brass-on-night` `#e7c873`; never body text on light
ground, never a fill larger than the seal, never a gradient — the
former foil-gradient token and its two uses (Christmas eyebrow
hairline, stat share bar) are deleted, replaced by flat
`--foil-hairline` / `--brass-graphic`. Semantic role aliases
(`--ground`/`--surface`/`--ink`/`--ink-muted`/`--line`/`--accent`/
`--success`/`--warning`/`--focus`) resolve through the chrome
tokens. Arabic rules live in tokens: `--type-ar-scale` 1.1,
`--leading-ar-body` 1.75 (RTL body consumes it),
`--leading-ar-heading` 1.25, `--tracking-ar` 0; every letterspaced
class is neutralised under RTL (night-viz label, world-panel number
and landing secondary CTA were the three gaps, now closed). Motion
has one scale: `--motion-micro` 120ms / `-standard` 200ms /
`-enter` 280ms / `-exit` 180ms / `-staged` 900ms cap,
`--ease-enter`/`-exit`/`-standard`; under
`prefers-reduced-motion` staged/enter collapse to a 120ms crossfade
budget with identical end states (legacy `--ds-dur*` collapse too;
identity layer carries no hardcoded ms — Detail30-D). States share
one grammar: loading tiers/skeletons, `StateNotice`
empty/error/success/info (icon + word, final state is default,
entrance only under no-preference); see `docs/workflow.md` (incl. the never-ship annoyance checklist). Radius/elevation/touch is a
closed set: `--radius-control` 8 / `-guest-control` 12 / `-surface`
12 / `-sheet` 16, `--elev-0/1` none (line separation), `--elev-2`
floating shadow, `--scrim`, `--touch-min` 44 / `--touch-door` 56,
`--focus-width/offset` 2/2 (identity focus ring consumes them).
Spacing steps are the closed 4px grid (`--space-1`…`--space-24`).
Rule layers now carry zero raw colour — no hex and no `rgb()` in
globals/identity (52 translucent literals became `--alpha-*`
primitives in tokens.css; comments and the `.bg-[#FAF6EF]` utility
selector exempt). No badge or glass utilities existed to remove
(the one `backdrop-filter` is `none` under forced-colors);
remaining gradients are photo scrims, hairline fades, dot pattern
and scroll masks — never fills, borders-as-decoration or text.

**Measured AA ratios (2026-12-22, computed from token values):**
chrome light on paper `#faf6ef` — ink 15.19:1, ink-2 6.57:1,
ink-3 5.05:1, accent 4.55:1, accent-strong 6.49:1, on-accent on
gold solid 6.76:1, danger 6.07:1, success 5.98:1, warning 6.58:1;
brass-ink on paper 5.91:1 and on ivory `#f5eedd` 5.50:1 (AA body;
the spec's ~6.3 estimate was optimistic — measured wins),
decorative brass on paper 3.47:1 (graphic bar only), brass on
night `#171310` 4.93:1, brass-graphic on night 7.63:1,
brass-on-night on night 11.35:1. Chrome dark on night — ink
15.97:1, ink-2 10.12:1, ink-3 6.83:1, accent 9.59:1,
accent-strong 11.35:1, danger 9.73:1, success 12.01:1, warning
12.81:1; ink on dark surface 14.38:1. Per-world pairs
(ink/ground · muted/ground · accent/ground · on-accent/accent ·
ink/soft), all ≥ 4.5:1 — wedding 14.58 · 6.05 · 4.96 · 4.96 ·
12.59; engagement 13.65 · 5.80 · 6.57 · 6.57 · 11.48; birthday
12.29 · 4.84 · 5.98 · 5.98 · 10.77; graduation 13.05 · 5.52 ·
8.15 · 8.15 · 11.21; organizer 15.19 · 6.57 · 6.49 · 6.49 ·
14.02; door 15.97 · 10.12 · 11.35 · 11.35 · 14.38; katb-kitab
12.32 · 5.10 · 4.76 · 4.76 · 10.24; henna 12.48 · 7.78 · 6.68 ·
6.68 · 10.46; baby-shower 10.44 · 5.22 · 4.98 · 4.98 · 9.09;
annual-dinner 15.45 · 7.94 · 7.63 · 7.63 · 13.48; conference
15.49 · 6.89 · 7.25 · 7.25 · 13.58; standing-reception 10.96 ·
4.72 · 5.75 · 5.75 · 9.17; halls 14.92 · 7.67 · 7.37 · 7.37 ·
12.97. Weakest body pair in the system: standing-reception muted
4.72:1 — passes, with the least headroom; do not lighten it.

**Do / don't (ours, from the tokens above):** do — one distinct
element + one next step per screen, emotion before features,
calm real imagery, quiet product motion (transform/opacity,
reduced-motion safe, no second motion engine), persona worlds
separated with zero clutter, guest copy never exposing internal
state. Don't — per-page colour leaks, gold fills everywhere,
generic dark-hero/effect-library looks, stock illustration as
identity, a new CSS layer for a screen (extend tokens/identity),
copying any reference's identity (study taste, ship ours,
aim stronger than the source). Palettes are judged in real UI
context (before/after screens), never as swatches alone;
per-occasion pattern is own-generated from world tokens
(quiet accent dot field), never a shipped third-party asset
without a per-asset licence check.

Study, never copy: Mithaq (live sample before sign-in, Arabic-first luxury,
one link), Dribbble SaaS class (guardrails §14: quiet chrome, loud data,
Cmd+K, KPI cards), Paperless Post (envelope ceremony), Linear/Stripe
(one accent, motion as affordance). Rejected: stock-photo soup, neon
gradients, coloured icon per KPI, fake charts, sidebar cosplay on mobile,
text sitting on busy photography.

## Screens on paper (before code)

### 1. Front door `/` — 390 / 1280, EN+AR, light+dark
```
brand · EN|عربي · theme            (existing masthead, unchanged words)
The invitation that seats itself.   (display serif, existing)
one positioning line                (existing)
[ arch-topped PHOTO panel: grand hall at night, candlelight ]
   no text on the photo; grain + slow scale drift only
Choose your night                   (existing section title)
[Weddings photo door] [Halls photo door]
[Conferences photo]   [Companies photo]
  each: photo (own world only) / name / one line / quiet arrow
[live demo invitation artefact]     (existing, proof below doors)
journey strip · quiet footer        (existing; no price/lock)
```
Photo doors replace flat SVG art; Atmosphere SVG stays as the
zero-byte fallback painted UNDER the photo (broken image = art, not hole).

### 2. Template gallery `/templates?persona=…` — live preview cards
```
persona title / one line
[ persona photo band ]
LIVE PREVIEW CARD (only this persona's starter; all-gallery = all four)
  left/top: phone-ish invitation preview — photo header, script name
            (sample name), sample badge, RSVP/seat/meal chips DERIVED
            from the starter snapshot (starterChips, unchanged truth)
  right/bottom: starter name, chips, [Start with this] [See live sample]
quiet switch to other worlds (existing, foot only)
```
Wedding card truth: invitation + RSVP, one link; seating is opt-in and
never appears as a wedding default chip/preview step.

### 3. Host dashboard — SaaS interior (host only, never guest/door)
```
rail (lg) / bottom bar (<lg)  +  [ Search…  ⌘K ] in rail & More sheet
Cmd+K palette: dialog, filter by typing (EN/AR labels), ↑↓ + Enter, Esc,
  destinations = the host-menu model only (one nav truth), no new routes,
  no guest data in the palette, focus returns to opener.
Night viz card (real stats only, no invented series):
  RSVP donut  confirmed / awaiting / declined  (centre = invited)
  attendance ring-bar arrived vs expected      (existing honest line)
  meal bars   only when meals exist            (counts from stats.meals)
  sr-only table of the same numbers; colour never the only encoding
  (labels + counts beside every segment).
```

### 4. Wedding envelope — physics, not a fade
```
sealed: photo/scrim (existing) + arch inset + wax seal at flap point
tap → seal pops (scale+fade, 240ms spring) →
      flap rotates open in 3D (rotateX, perspective, 620ms spring) →
      inner card rises 18px as envelope settles, then film rises
reduced-motion: instant open, no rotation (existing guarantee kept)
guest sees: names, date, "tap to open" — never SaaS chrome/price/lock
```

### 5. Motion system (tokens, design-system.css)
`--ds-ease` spring-ish cubic-bezier(.22,1,.36,1); durations 160/320/620ms;
transform+opacity only; reveals ≤700ms once; photo drift 24s alternate
scale 1→1.04; every animation off under prefers-reduced-motion.

## Imagery: licence + performance budget
Own generated imagery (see docs/imagery-licences.md for provenance,
prompts, sha256): representative rooms, NOT a real venue, never captioned
as one, never stored in the DB (static `public/imagery/`, next/image).
Budget: ≤220 KB per file at 1600w, ≤800 KB total set; hero `priority`,
doors/gallery lazy; `sizes` per slot; AVIF/WebP via next/image;
Atmosphere SVG underlay = graceful failure. No external hotlinks.

## Persona separation / constants
Each door/gallery shows only its world + its photo. Guest surfaces get
no Cmd+K, no viz, no price/lock/registration. EN English only, AR Arabic
only (new keys in both dicts). No auto-send, no paid service, CRON_SECRET
untouched, no test data on live (scratch DB only).

## Design3 slice 1 — dashboard density (screens on paper, before code)

Diagnosis at cf0ad62: the host interior is a 46rem single column even
at 1280 (rail + narrow ribbon + empty paper), 44px serif title, groups
56px apart, KPI cards centred with no share/context, donut + attendance
+ meals stacked as three full-width slabs. Dribbble-best SaaS pattern
(study, never copy): wide canvas, 12-col grid, KPI cards with honest
share bars, viz beside live state, compact group rhythm, imagery depth
in the masthead, quiet chrome / loud numbers, motion as affordance.

```
1280: [rail 256][canvas <=1152, pad 32]
  masthead card: title+meta+action pills | persona photo panel (arch,
    gradient into surface, slow drift)  — imagery depth, host-only
  Tonight: exception inbox (full, compact)
  KPI row x4: label / 36px tabular number / share-of-invited bar + %
    (derived from real stats only; invited=100% reference, no trend)
  grid 7/5: NightViz donut+meals | attendance live card (dark, gold bar)
  hall map full width; meals + catering freeze side by side (lg)
  groups: 32px rhythm, 20px heading, need badge, chevron spring
390: photo strip 112px over title 28px; action pills wrap; KPI 2x2;
  viz/attendance stack; bottom bar unchanged; one clear next step.
AR: RTL mirrors (rail right, bars grow from right, no tracking).
Dark: same tokens re-derived; photo panel keeps shade; KPI share bar
  gold on line track. Reduced-motion: drift/hover/bar-grow off.
```
Constants: no new data, no invented series/trend, guest/door untouched
(never mount HostMenu/dashboard), EN/AR purity (new keys both dicts),
wedding = invitation+RSVP one link, seating opt-in (unchanged).

## Identity elevation + Christmas Edition (2026-12-15, Creative Director round)

Screens imagined before code. Waheed gate per screen: emotion first
(candlelit arch / couple names), measured 60-30-10, one distinct
element (the arch), one next step, choice diet, calm real imagery.

### The Seat identity, named
**The Arch at Night.** One motif everywhere: the arch doorway with
a star/diamond at its crown — landing hero, organizer band,
dashboard masthead, invitation seal, Christmas scene. Materials:
ivory paper, champagne foil hairlines, deep night ink; evergreen
is the seasonal third material, burgundy only a berry note.
Typography: Cormorant display / Great Vibes names / Amiri Arabic
formal display; Arabic never letterspaced (blanket RTL guard,
dir=ltr islands exempt).
Cohesion22 public (2026-12-22): flat brass seal (no gold gradient),
one arch keyline per invitation, public header on templates,
Arabic eyebrow hierarchy by weight/size.
Fonts slice (2026-12-22, spec §4): shared UI sans is now Inter
(EN, variable) + IBM Plex Sans Arabic (AR, 400/600/700) via
next/font/google in src/app/fonts.ts — build-time download,
self-hosted from our origin (CSP font-src 'self', no runtime CDN),
both SIL OFL 1.1, display swap. Montserrat imports deleted (one
UI voice, not layered); Cairo kept only as birthday Arabic
display voice (--font-display-birthday-ar); per-world display
tokens --font-display-en/ar name the shipped voices. Fraunces /
Aref Ruqaa / Bricolage Grotesque / IBM Plex Mono NOT adopted
(bloat; Cormorant/Amiri/Cairo already separate the worlds).
60-30-10 budgets remain tokens (--budget-* in tokens.css):
accent ≤10% guest/public, ≤5% ops, brass ≤3% inside it.
Colour: existing 12-step token contract untouched; identity.css
adds evergreen + foil + arch-radius + focus/selection/micro-motion
tokens, light and dark re-derived, contrast pairs named in report.
Motion: transform/opacity only, spring ease, reduced-motion stills
everything including snow.

### Christmas Edition — Winter Arch
Not a tree, not red/green paint: a candlelit evergreen night under
the house arch. (1) Landing campaign band: arch-framed SVG scene,
candle glow, slow snow, one CTA to the live sample. (2) A real
fourth invitation design `winter-arch` in the catalogue — couple
selects it in Settings/sample/creation, persists per event, guest
sees evergreen/ivory/foil ceremony; hall/seating/QR stay opt-ins.
(3) Campaign copy EN+AR, warm, no price/lock/jargon.

## Design depth Slice B — landing + dashboard/editor (base df32cab)

Diagnosis by eye (before shots, EN/AR 390/1280 light/dark): landing
hero was a beautiful photograph with nothing working in it — proof
(the demo artefact) sat far below the doors; dashboard cards were
flat white slabs on flat paper, KPI share bars flat gold; editor
inputs flat wells with no material or focus thread. Global-brand
bar (study, never copy): Linear/Stripe material restraint, Apple
light-from-above surfaces, Paperless Post plate-mark frames.

Screens on paper:
```
landing hero: headline -> arch photo (foil frame + offset echo,
  candle vignette) -> WORKING STRIP overlapping the arch foot:
  [mini invitation: real demo name+month] [seat constellation
  gold/burgundy/quiet] [entry card, foil diamond] labels
  Invitation/The hall/Your card, ONE CTA into the live sample
  -> persona doors (choice) -> rest unchanged
dashboard: candlelight ambient, masthead inner foil frame,
  KPI cards paper-edge + foil-gradient share bar in a well,
  card headings on a fading foil thread, legend hairlines,
  rail active = gold tick, Cmd+K foil-edged
editor: input wells (inset shadow), hover foil border, focus
  gold ring + accent border, placeholder ink-3, summary marker
  gold; labels air. Same host-interior root as dashboard.
```
Waheed per surface: emotion first (light, arch, working beats),
60-30-10 measured (ground/surface-ink/foil-line-and-glow; foil
never a fill except the existing .btn-primary CTA), one distinct
element (working strip / loud number / calm form), one next step,
choice diet unchanged (no new choices, no new copy keys).
Material tokens `--depth-*` in identity.css (light + dark
re-derived); no new text colour — words stay on verified chrome
pairs, foil/candle decorative only. Motion transform/opacity/
shadow, hover-capable only, still under reduced-motion;
forced-colors + print fallbacks. Zero JS/images added.
Owned: identity.css (appended layer), page.tsx (hero strip),
DESIGN.md. Dashboard/editor components NOT edited — depth targets
their existing classes (listed in the identity.css header).
The little teddy stays nameless, at the hero edge, never centre.

## Figma-polish round (base `7bf413d`) — token map + consistency

Code ↔ Figma variables are 1:1 through the `--figma-*` aliases in
`src/app/identity.css` (they resolve through the identity tokens, so
light/dark/RTL follow automatically — never hard-code the hex in a
component):

| Figma variable | Code alias | Light | Dark |
|---|---|---|---|
| Ivory / paper | `--figma-ivory` | `#faf6ef` | `#171310` (night) |
| Ivory / card | `--figma-ivory-card` | `#fffdf8` | `#241d16` |
| Evergreen / night | `--figma-evergreen` | `#0d231a` | `#0d231a` |
| Evergreen / lift | `--figma-evergreen-lift` | `#153222` | `#153222` |
| Champagne foil | `--figma-foil` | `#c9a227` (fills/borders) | `#c9a227` |
| Foil text | `--figma-foil-text` | `#6e5613` | `#e7c873` |
| Ink | `--figma-ink` | `#2a1d13` | `#f5eedd` |
| Radius / card | `--figma-radius-card` | `16px` | `16px` |
| Radius / arch | `--figma-radius-arch` | `999px 999px 24px 24px` | same |
| Radius / pill | `--figma-radius-pill` | `999px` | `999px` |

Consistency fixes in this round: chrome warmed from grey/white to
ivory/night (`CHROME_LIGHT`/`CHROME_DARK` in design-tokens.ts +
globals.css parity, contrast-gated); gold-as-text migrated off
`#c9a227`-on-light at door/organizer/monogram/checklist/invite
eyebrows (venue surfaces derive via `eyebrowGold(theme)`, the entry
ticket keeps fixed dark gold on its paper-white); one card radius;
44px primary targets; 16px phone fields (no iOS focus zoom);
browser theme-color ivory/evergreen; bilingual arch error
boundaries (`error.tsx` + `global-error.tsx`) so no guest/door
phone ever lands on a default English error page.

**Coherence36 Lane D — one primitive grammar (2026-12-31):**
Research basis (studied, never copied): Carbon/Radix token tiers
(primitive → semantic → component, one definition site per
component), GOV.UK error/disabled patterns (reason beside the
control, error at the field), NN/g state visibility (hover/
focus/disabled are named states, never opacity). Waheed:
emotion first, one vivid next step (60-30-10), choice diet —
one primary, one secondary, one quiet link per surface.
Audit that forced this: 506 class selectors / 1,530 definition
occurrences across 12 CSS files; `.btn-primary` duplicated
`.btn-primary` verbatim at the file tail; `.btn-secondary`
defined in 3 places; `.host-interior .card` redefined
3× with conflicting treatments (de-carded, then re-carded);
`state-notice-no-results` existed in the component union with
no CSS rule; disabled had NO system style (identical to
enabled in the matrix, pages improvised `disabled:opacity-*`
95×); bare `.field` was 19px tall / 13.3px type on
desktop (padding/font lived only in call-site utilities);
global `a:hover{opacity:.85}` + `button:hover{brightness}`
washed measured contrast pairs; identity.css flattened the
skeleton shimmer globals defined. Root cause: verbatim patch
layers where later rules silently override earlier ones, and
primitives that were colour-only, forcing every page to
re-state size/padding/type (543 `<button>`, 647 `rounded-full`,
302 opacity utilities, 859 inline styles).
Contract (page lanes A/B/C): a bare primitive is finished —
add only layout utilities (margin/width), never re-state
padding/radius/font-size/opacity. Primary `.btn-primary`
(legacy alias `.btn-primary`, same rule) vivid pill, 44px floor,
15px; secondary `.btn-secondary` (aliases `.btn-secondary`,
`.btn-secondary`) surface pill; quiet `.quiet-link`; back
`.back-link` via `BackLink` (named destination, 44px). Field
`.field` (alias `.field`) 48px, 16px type, placeholder
ink-3, `[aria-invalid]` danger ring, disabled named pair.
Card `.card` (alias `.card`, `.card-admin` same
treatment; `.card-live` night artefact only). States
`StateNotice` empty/no-results/error/success/info + shaped
`.skeleton` loading; `ErrorNotice` speaks the same grammar.
Disabled = `--disabled-*` pair at full opacity (5.76:1 light,
7.61:1 dark) + reason beside it, never opacity. Layout
defaults live in `@layer components` (identity.css tail) so a
genuine page utility still wins; colour/state rules stay
unlayered in globals.css so no utility washes a pair.
Measured pairs: primary 14.27:1 (hover 15.90), secondary
15.48 light / 14.81 dark, field 15.48, placeholder 6.14 /
8.70, error 5.88 / 8.98, success 5.77 / 10.32, empty 7.79 /
10.83, focus 6.63 / 13.71 — all ≥4.5:1 (focus ≥3:1).
NOT done here: page call sites still carry redundant
px/py/text/opacity utilities (harmless, utilities win layout,
system wins colour/state) — lanes A/B/C strip them as they
touch pages; `.btn-primary` rename waits for that sweep;
host-interior card overrides remain a deliberate denser
variant; raw hex in invitation-world CSS modules is template
art, not platform chrome.
