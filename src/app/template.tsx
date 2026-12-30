"use client";

/**
 * The one route transition (Identity34). Researched grammar:
 * a page change answers "where did I land" with a short
 * opacity settle (280ms enter token, transform-free so fixed
 * bottom bars/rails are never re-anchored mid-flight), and
 * keyboard focus moves to the new page's main region so the
 * next Tab starts at the top — not wherever the old page left
 * it. Mouse/touch navigation, hash jumps (rooms), back/forward
 * and first load never steal focus: only a plain internal-link
 * activation arms the move. Guest invitation and door keep
 * their own entrances untouched (persona-true: the seal ritual
 * and the door scan are never dimmed by platform chrome).
 * Reduced motion: tokens collapse the fade; focus still moves
 * (information, not decoration).
 */
import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";

let armedByLink = false;
let listening = false;

function armOnInternalLink() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const anchor = (e.target as Element | null)?.closest?.("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    if (href.startsWith("/") && !href.startsWith("//") && anchor.getAttribute("target") !== "_blank") {
      armedByLink = true;
    }
  }, true);
}

export default function Template({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const ownEntrance =
    pathname.startsWith("/invite") || pathname.startsWith("/door") || pathname.startsWith("/checkin");

  useEffect(() => {
    armOnInternalLink();
    if (!armedByLink || ownEntrance) return;
    armedByLink = false;
    if (window.location.hash) return; // room/anchor jump owns focus+scroll
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [pathname, ownEntrance]);

  if (ownEntrance) return <>{children}</>;
  return <div className="route-enter">{children}</div>;
}
