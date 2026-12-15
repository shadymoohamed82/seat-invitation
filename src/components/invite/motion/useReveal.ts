"use client";

/**
 * Scroll reveals (slice C): one IntersectionObserver, reveal once,
 * never re-hide. Content is visible by default (SSR/no-JS/reduced
 * motion all show the still design); the hook only *arms* the
 * hidden start state on elements below the fold, in a layout
 * effect before paint, so nothing flashes and nothing can strand
 * invisible. `instant` (return visit — ceremony already opened)
 * skips every reveal: land on names/date/reply, no replay.
 */
import { useLayoutEffect, type RefObject } from "react";
import styles from "./motion.module.css";

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function useReveal(
  rootRef: RefObject<HTMLElement | null>,
  opts: { instant?: boolean; deps?: unknown[] } = {},
) {
  const { instant = false, deps = [] } = opts;
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (instant || prefersReducedMotion() || !("IntersectionObserver" in window)) {
      root.classList.add(styles.still);
      root
        .querySelectorAll("[data-reveal]")
        .forEach((el) => el.classList.add(styles.instant));
      return;
    }
    root.classList.add(styles.armed);
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add(styles.in);
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );
    root.querySelectorAll("[data-reveal]").forEach((el) => {
      // Already on screen at mount: show settled, never flash-hide.
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
        el.classList.add(styles.instant);
      } else {
        io.observe(el);
      }
    });
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instant, ...deps]);
}
