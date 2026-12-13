"use client";

/**
 * Dashboard division — one gold group heading + its sections
 * (Details Wave 2 slice 3). The facts (which sections, which
 * badge, what starts open) live in the pure leaf dashboardGroups.ts;
 * this file renders a group and owns the open/closed state hook.
 *
 * Collapse is VISUAL ONLY: children stay mounted (hidden), so
 * section state, the approval queue's fetch, polling counts and
 * the print targets all survive a collapse — and `print:block`
 * means a collapsed Share & print group still prints its plan.
 * Tonight has no toggle: it is always open.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import { formatNeedsCount } from "@/lib/i18n-client";
import { eyebrowGold, type VenueTheme } from "@/lib/types";
import {
  DASHBOARD_GROUPS,
  groupForHash,
  initialOpenGroups,
  openGroupsOnNeedChange,
  type DashboardGroupId,
  type GroupNeedCounts,
  type GroupOpenState,
} from "./dashboardGroups";

/**
 * Open/closed state for the five groups. Starts from the needs at
 * first render (needy groups open, calm groups collapsed), auto-
 * opens a group when a need arrives by poll, and opens the group
 * a `#anchor` lands in — on load, on hash change, and on click
 * (a NeedsYou link whose hash is already current fires no
 * hashchange, so the click is heard directly). The coming host
 * menu gets the same behaviour for free by linking to the group
 * anchors.
 */
export function useDashboardGroups(needs: GroupNeedCounts) {
  const [open, setOpen] = useState<GroupOpenState>(() => initialOpenGroups(needs));
  const prevNeeds = useRef(needs);

  useEffect(() => {
    const prev = prevNeeds.current;
    prevNeeds.current = needs;
    // Compare counts, not identity: the composer rebuilds the
    // counts object on poll renders, and an unchanged count must
    // not reopen (or re-render) anything.
    if (DASHBOARD_GROUPS.some((g) => prev[g.id] !== needs[g.id])) {
      setOpen((o) => openGroupsOnNeedChange(prev, needs, o));
    }
  }, [needs]);

  const openForHash = useCallback((hash: string) => {
    const groupId = groupForHash(hash);
    if (!groupId) return;
    setOpen((o) => (o[groupId] ? o : { ...o, [groupId]: true }));
    // The browser's own anchor scroll ran while the section was
    // hidden and landed nowhere; scroll once it is visible.
    requestAnimationFrame(() => {
      document.getElementById(hash.replace(/^#/, ""))?.scrollIntoView({ block: "start" });
    });
  }, []);

  useEffect(() => {
    if (window.location.hash) openForHash(window.location.hash);
    const onHashChange = () => openForHash(window.location.hash);
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]');
      const href = anchor?.getAttribute("href");
      if (href && href.length > 1) openForHash(href);
    };
    window.addEventListener("hashchange", onHashChange);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
    };
  }, [openForHash]);

  const toggle = useCallback((groupId: DashboardGroupId) => {
    setOpen((o) => ({ ...o, [groupId]: !o[groupId], tonight: true }));
  }, []);

  return { open, toggle };
}

export default function DashboardGroup({
  groupId,
  needCount,
  open,
  onToggle,
  theme,
  children,
}: {
  groupId: DashboardGroupId;
  /** Badge count; 0 shows no badge. */
  needCount: number;
  open: boolean;
  onToggle: (groupId: DashboardGroupId) => void;
  theme: VenueTheme;
  children: ReactNode;
}) {
  const { dict } = useLang();
  const def = DASHBOARD_GROUPS.find((g) => g.id === groupId)!;
  const headingId = `${def.anchor}-heading`;
  const bodyId = `${def.anchor}-body`;
  const gold = eyebrowGold(theme);

  const headingRow = (
    <>
      <span className="eyebrow text-base" style={{ color: gold }}>
        {dict[def.titleKey]}
      </span>
      {needCount > 0 && (
        <span className="bg-gold-solid inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold">
          <span aria-hidden>{needCount}</span>
          <span className="sr-only">
            {formatNeedsCount(needCount, dict.dashGroupNeedsOne, dict.dashGroupNeeds)}
          </span>
        </span>
      )}
      <span aria-hidden className="flex-1 border-t opacity-50" style={{ borderColor: gold }} />
      {!def.alwaysOpen && (
        <ChevronDown
          aria-hidden
          size={20}
          className={`shrink-0 transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
          style={{ color: gold }}
        />
      )}
    </>
  );

  return (
    <section
      id={def.anchor}
      aria-labelledby={headingId}
      className={`${def.alwaysOpen ? "mt-6" : "mt-10"} scroll-mt-6`}
    >
      <h2 id={headingId}>
        {def.alwaysOpen ? (
          <span className="flex min-h-11 items-center gap-3">{headingRow}</span>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => onToggle(groupId)}
            className="flex min-h-11 w-full items-center gap-3 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            style={{ outlineColor: gold }}
          >
            {headingRow}
          </button>
        )}
      </h2>
      <div id={bodyId} hidden={!open} className={open ? undefined : "print:block"}>
        {children}
      </div>
    </section>
  );
}
