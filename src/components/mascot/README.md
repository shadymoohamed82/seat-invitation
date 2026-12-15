# The little teddy — the Seat companion (no name)

A small teddy whose body is the brand arch: round ears over an
evergreen waistcoat cut as an arch, champagne bow tie, one gold
star pin. He has **no name** — Shady ruled 2026-12-15 that the bear
is nameless and the proposed names were not liked. Never name him
in copy, docs or code comments; he is simply the little teddy.

He is a companion character, never a logo and never a seal. The
removed brand monogram stays removed. The wedding envelope seal
with the couple's initials is a separate ritual and stays untouched.

## States (his job, not decoration)

| State | Moment | Pose |
| --- | --- | --- |
| `welcome` | Landing / organizer home greeting | One paw raised, waving |
| `seal` | Beside the invitation opening, subtle | Eyes closed, holding the sealed envelope |
| `door` | Door-team friendly moments | Holding a candle lantern |
| `empty` | Empty states | Sleepy-calm, holding a blank invitation card |
| `success` | Confirmation / celebration | Both paws up, gold sparkles |

## Where he appears

- Landing hero side (welcome), organizer empty states (empty),
  confirmation success (success).
- Door team surfaces and the invitation opening only as a quiet
  companion at the edge — never centre stage.

## Where he never appears

- On the formal wedding invitation face, unless the couple opts in.
- Blocking or decorating door operations (scan, check-in actions).
- Beside errors, payment, security, lock or apology copy.
- As a second distinct element on a screen that already has one
  (one distinct element + one next step per screen).
- With price, lock or internal jargon copy. Ever.

## Rules of the drawing

- Original hand-authored SVG paths only — no stock, no traced art.
- Palette is tokens (`--mascot-*` in identity.css): cocoa fur,
  cream, evergreen waistcoat, champagne gold as the ~10% accent.
- Silhouette test: filled solid, ears + arch body still read as the little teddy.
- Decorative by default (`aria-hidden`); pass `label` only when he
  carries meaning the text does not.
- Motion: slow bob/wave, transform-only, still under
  `prefers-reduced-motion`.
