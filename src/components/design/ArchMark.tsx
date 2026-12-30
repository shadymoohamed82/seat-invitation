/**
 * Arch-in-the-Night mark — the ONE frame glyph (approved boards
 * 2026-12-30): the arch is the doorway to the night, the vivid
 * lime dot is your seat, waiting. Arch stroke follows
 * currentColor (ink on cloud, cloud on night); the seat-dot is
 * always vivid — the one action colour, never recoloured.
 * Decorative: the brand word beside it carries the name.
 */
export default function ArchMark({ className = "h-6 w-6 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M5 21V11a7 7 0 0 1 14 0v10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="17.5" r="2.6" fill="var(--vivid)" />
    </svg>
  );
}
