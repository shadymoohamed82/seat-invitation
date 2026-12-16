"use client";

/**
 * Scroll-spy for in-page anchor navs (clarity slice C, audit
 * P1-7) — the same band HostMenu already proved on the dashboard
 * (rootMargin -15%/-70%: the section crossing near the top is
 * current), shared by the home business nav and the settings
 * group nav instead of reinvented per page. Clicking a pill sets
 * it active at once; the observer confirms on arrival. A matching
 * URL hash wins on first paint. Returns [activeId, setActiveId].
 */
import { useEffect, useState } from "react";

export function useScrollSpy(
  ids: readonly string[],
): [string, (id: string) => void] {
  const [active, setActive] = useState(ids[0] ?? "");

  useEffect(() => {
    const fromHash = window.location.hash.replace("#", "");
    if (ids.includes(fromHash)) setActive(fromHash);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
    // ids are a stable module-level list at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return [active, setActive];
}
