"use client";

/**
 * Reveal — sections rise once on entry (motion as affordance).
 * IntersectionObserver, transform/opacity only (see
 * design-system.css). Reduced motion or no IO: content is simply
 * visible — motion never gates reading.
 */
import { useEffect, useRef, type ReactNode } from "react";

export default function Reveal({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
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
  return (
    <div ref={ref} className={`ds-reveal ${className}`}>
      {children}
    </div>
  );
}
