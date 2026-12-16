/**
 * Arch-in-the-Night mark — the ONE frame glyph (check11-c frame
 * markup merge). HostHeader used to inline its own copy; the mark
 * now lives here so every frame draws the identical arch + star.
 * Decorative: the brand word beside it carries the name. Tokens
 * only via currentColor; season editions restyle colour, never
 * the shape. Server-safe leaf, no copy.
 */
export default function ArchMark({ className = "h-6 w-6 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M5 21V11a7 7 0 0 1 14 0v10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12 3.5l1.1 2.6L15.7 7l-2.6 1.1L12 10.7l-1.1-2.6L8.3 7l2.6-.9L12 3.5z" fill="currentColor" />
    </svg>
  );
}
