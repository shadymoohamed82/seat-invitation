"use client";

/**
 * Reveal — sections rise once on entry (motion as affordance).
 * IntersectionObserver, transform/opacity only (see
 * globals.css (former design-system section)). Reduced motion or no IO: content is simply
 * visible — motion never gates reading.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export default function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  /** Stagger offset in ms (capped); pure transition-delay. */
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      return; // visible by default; motion never gates reading
    }
    // Lane A fade-blank root fix: content already in (or near)
    // the viewport at mount was readable in SSR HTML — arming
    // it hid it again (visible -> blank -> fade). Only arm
    // what starts below the fold; in-view content never blanks.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.classList.add("ds-armed");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            el.classList.add("ds-in");
            io.disconnect();
          }
        }
      },
      { threshold: 0, rootMargin: "240px 0px" },
    );
    io.observe(el);
    // Never leave content hidden: reveal regardless after 1.2s.
    const fallback = setTimeout(() => el.classList.add("ds-in"), 1200);
    return () => { io.disconnect(); clearTimeout(fallback); };
  }, []);
  const capped = Math.min(Math.max(delay, 0), 600);
  return (
    <div
      ref={ref}
      className={`ds-reveal ${className}`}
      style={{ "--ds-reveal-delay": `${capped}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}
