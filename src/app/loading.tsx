/**
 * Global loading skeleton — designed state family (visual feeding 2):
 * arch mark + calm skeleton lines, no spinner dead-end, no copy that
 * needs a language (the shell language may not be known yet). The
 * glyph is the ONE ArchMark (check12 leftover: this file inlined its
 * own copy at a different stroke weight, so the first paint of every
 * cold navigation drew a slightly different brand mark).
 */
import ArchMark from "@/components/design/ArchMark";

export default function Loading() {
  return (
    <main className="loading-arch" aria-busy="true">
      <div className="loading-arch-card">
        <ArchMark className="loading-arch-mark h-10 w-10" />
        <div className="loading-skel" aria-hidden="true" />
        <div className="loading-skel short" aria-hidden="true" />
      </div>
    </main>
  );
}
