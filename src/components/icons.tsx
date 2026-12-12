/**
 * Shared icons — crown (VIP) and plate (meal) marks, drawn identically
 * everywhere they appear: the entry card, the meal picker
 * (ConfirmStep), the door success moment (DoorView) and the seat map.
 * Client-safe leaf in src/components (feature boundaries row 4, D-4-2):
 * never behind a feature server barrel. No emoji, no new asset; the
 * SVGs are unchanged from their EntryCard original (Step 8, F P9a).
 * The seat map's byte-identical CrownIcon copy was deduped onto this
 * definition in row 4 (4A).
 */

export function CrownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-1.5 9h-15L3 8zm1.8 10h14.4v1.8H4.8V18z" />
    </svg>
  );
}

/** Small plate mark for the meal line (no emoji, no new asset). */
export function PlateIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden>
      <circle cx="12" cy="12" r="9" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="4.5" strokeWidth="1.8" />
    </svg>
  );
}
