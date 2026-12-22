# Agent design studio — a different design when ours is not liked

Status: pure library (`src/lib/agent-design.ts`, re-exported from
`agent-brain.ts` like `agent-plan`), tests in
`tests/agent-design.test.ts`. **No route, no UI surface, no flag
flip** (status since corrected: `AGENT_TOOLS` is on by default
since the activation round). The organizer panel that shows
these proposals and applies a chosen one is a flag-round step —
named NOT done below.

## Why this shape (research, study never copy)

- Invitation catalogues (Mithaq-class) win on a few curated,
  genuinely different worlds with an opening ritual — not on
  recolours of one shape. Our catalogue already has four worlds
  (`arch-ivory`, `garden-dusk`, `quiet-line`, `winter-arch` in
  `src/lib/shared/wedding-design.ts`); the studio measures
  "different" against them and adds agent-only alternatives.
- AI design generators stay premium only when bound to
  machine-readable tokens and an allowlist, with deterministic
  checks rejecting off-system output ("AI proposes, determinism
  disposes" — design-systems-as-guardrails literature checked
  2026-12-17). Free-form generated CSS is how generated design
  goes off-brand and inaccessible. So: **no model call at all by
  default**; if a model is ever used, `sanitizeDesignChoice`
  lets it only pick an id among already-validated proposals.
- Waheed, applied: emotion before features (the opening ritual
  and the couple's names are the design), measured 60-30-10 per
  proposal (accent ≤ 10, audited in code), one distinct element
  (`couple-names`), one next step (`open-then-reply`), choice
  diet (2–3 alternatives, never a wall), calm real imagery
  (`courtyard-dawn` is photo-first with the couple's own photo).
- Persona-true: a design is presentation only. Nothing here
  forces hall, seating, meals or QR; confirmation-only, hall+3D
  without QR, and the full flagship all render in any proposal.

## What it does

`proposeDesigns(taste)` — input: occasion, stated taste (palette
mood, formality, motif, language) and the current design id the
couple dislikes. Output: 2–3 `DesignProposal`s ranked
deterministically by taste fit (same input, same output, zero
model cost). Eight named patterns: the four shipped catalogue
worlds plus `courtyard-dawn` (photo-first split arch),
`midnight-foil` (names full-bleed on near-black),
`olive-manuscript` (marginalia column) and `rosewood-salon`
(framed salon card). Each proposal is a complete token set
inside Arch identity guardrails: evergreen/champagne-foil family
themes as a full `VenueTheme` for the existing settings path,
arch radius, EN+AR type pairing (Cormorant/Amiri display,
Inter/IBM Plex Sans Arabic body), motion level with a reduced-motion twin,
plain-words EN/AR name, why-it-fits, and what changes versus the
disliked design.

Distinctness is shape, not colour: every proposal carries a
`shapeSignature` (ritual | layout | motif | name style | seal |
ground tone) and must differ from the current design and from
each other pick in at least 3 of 6 axes. A recolour of the same
shape cannot be offered.

## Guardrails in code

`reviewDesignProposal` / `reviewDesignSet` refuse: duplicate of
current, same-shape recolour, signature mismatch, malformed hex,
any text pair (ink/muted/accent-text on ground and surface)
below WCAG AA 4.5:1 — computed with the existing `contrastRatio`,
accent text derived via `eyebrowGold` so foil stays a hairline
and readable text is AA — allocation not summing to 100 or
accent over 10, EN/AR impurity, missing Arabic name, forbidden
guest copy (price/lock/registration/QR/internal state),
Arabic-unsafe typography (letter-spacing must be 0, no uppercase,
RTL true), missing reduced-motion variant, and anything not
approval-bound. `proposeDesigns` itself only returns proposals
that pass review.

## Approval boundary

A proposal is inert data: `requiresHumanAction: true`,
`autoApply: false`, `applyVia: "organizer-approval-settings"`.
It never executes, sends or applies. The only path to a live
invitation is the organizer choosing it and approving through
the existing settings path (theme override / design choice),
under the same tenant isolation as every other setting. No guest
PII enters a proposal; taste is stated preference only.

## NOT done (named)

- Organizer panel / route showing proposals and applying a
  chosen one (flag-round step; needs the ceremony renderer to
  honour agent-only patterns' ritual/layout/motif, today only
  catalogue ids render fully — agent-only proposals apply their
  theme tokens via settings override, ritual/layout are the
  renderer's next step).
- No model integration (deliberate; sanitizer contract only).
- No persistence of proposals, no analytics on picks.
- Visual proof on a real phone remains Shady's pass; this slice
  proves shape/contrast/purity in tests, not beauty.
