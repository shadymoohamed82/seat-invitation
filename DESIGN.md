# Design — Arch, Night & the Real Room

**Current state (release `3.0.0-beta.1`):** screens-depth passes (landing/dashboard/editor/invitation/door/solutions/trust — one distinct element + one next step, 60-30-10, calm; `src/app/globals.css` former screens-depth section), solution + Egyptian local occasion pages, explained counters, personalized named invitations beside the one-link choice, clarity wayfinding frame, one gold landing CTA, CmdK accelerator on /home, per-route loading skeletons, worlds-purity halls (no hall repeated under another name/colour), template finder, guided demo try-it, teddy AI support (nameless), 3D aisle breathing room, and one
Arch-in-the-Night identity system across the whole platform —
landing, organizer home, templates gallery, editor, invitation and
door (`src/app/identity.css`). The Winter Arch (Christmas) look is
an edition of that one system, not an isolated invitation piece.
Eleven distinct occasion ceremony worlds, each its own shape,
imagery and ritual; the wedding opens with a couple-initials
envelope seal tapped to enter (the brand monogram seal stays
removed). The little teddy mascot is deliberately nameless and
appears only on welcome/empty/success surfaces. Honest verdict:
FIX-closer, not PASS — Shady's phone pass is the design PASS, and
green tests alone never close a surface (research → Waheed theory →
screens → before/after his eyes judge). The design-lead record
below (base `71e86ed`) is kept as history; where it conflicts with
this header, the header and the code win.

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
hex (pinned by `tests/shape-sa-tokens.test.ts`).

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
Typography: Cormorant display / Montserrat UI / Great Vibes names /
Amiri+Cairo Arabic (no new font, Arabic never letterspaced).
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
never a fill except the existing .btn-gold CTA), one distinct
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
