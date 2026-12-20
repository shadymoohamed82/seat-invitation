# Seat Invitation — asset & craft rules (Transform3)

Two sources, never ten. Every surface draws from exactly these:

1. **One icon system: `lucide-react`.** No emoji/glyph-as-icon
   (no ✅ ⚠ ✕ as UI), no second icon library, no icon aggregator.
   If lucide lacks it, draw one original SVG in the same stroke
   language — do not import another set.
2. **One font direction per world**, locked families already in
   the repo (Arabic typography leads: Amiri/Cairo; Latin display
   per occasion world). No new family without deleting one.
   Numbers/dates stay LTR-stable inside RTL.

**One watched motion moment**: the confirmation arch draws itself
and the seal stamps (~1.2s, original SVG/CSS, no Lottie/library).
Everywhere else motion is quiet transform/opacity, and
`prefers-reduced-motion` always lands on the finished still.
Success is text, never motion alone.

Constants that never bend: security first; no automatic sending
ever; account-based access, no secret host link; EN English only,
AR Arabic only; guest/door never see price, lock or registration;
no image generation; no paid services; teddy has no name and is
never the formal face of a wedding invitation.
