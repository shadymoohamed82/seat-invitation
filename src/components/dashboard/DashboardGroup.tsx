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
import type { VenueTheme } from "@/lib/types";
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
export function useDashboardGroups(needs: GroupNeedCounts, opts?: { shareFirst?: boolean }) {
  const [open, setOpen] = useState<GroupOpenState>(() => initialOpenGroups(needs, opts));
  const shareFirstSeen = useRef(Boolean(opts?.shareFirst));
  useEffect(() => {
    // Data loads after first render: when the event proves to be a
    // wedding/confirmation shape, open Share once (the one link is
    // the first job); a later manual collapse is respected.
    if (opts?.shareFirst && !shareFirstSeen.current) {
      shareFirstSeen.current = true;
      setOpen((o) => (o.share ? o : { ...o, share: true }));
    }
  }, [opts?.shareFirst]);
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
  theme: _theme,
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
  const { dict, lang } = useLang();
  const def = DASHBOARD_GROUPS.find((g) => g.id === groupId)!;
  const headingId = `${def.anchor}-heading`;
  const bodyId = `${def.anchor}-body`;
  const index = DASHBOARD_GROUPS.findIndex((g) => g.id === groupId) + 1;

  const headingRow = (
    <>
      <span aria-hidden className="host-index">{String(index).padStart(2, "0")}</span>
      <span className="chrome-title text-lg sm:text-xl">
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
      <span aria-hidden className="chrome-border flex-1 border-t" />
      {!def.alwaysOpen && (
        <ChevronDown
          aria-hidden
          size={20}
          className={`chrome-ink-2 shrink-0 transition-transform ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
        />
      )}
    </>
  );

  return (
    <section
      id={def.anchor}
      aria-labelledby={headingId}
      className={`${def.alwaysOpen ? "mt-8" : "mt-10"} scroll-mt-6`}
    >
      <h2 id={headingId}>
        {def.alwaysOpen ? (
          <span className="flex min-h-11 items-center gap-4">{headingRow}</span>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => onToggle(groupId)}
            className="flex min-h-11 w-full items-center gap-4 text-start"
          >
            {headingRow}
          </button>
        )}
      </h2>
      {/* UX-C: what this section does, in one plain line — visible
          even collapsed, so opening a group is an informed tap. */}
      <p className="chrome-ink-2 mt-1 ps-10 text-sm leading-relaxed sm:ps-12">
        {lang === "ar" ? def.purposeAr : def.purposeEn}
      </p>
      <div id={bodyId} hidden={!open} className={`host-group-body ${open ? "" : "print:block"}`}>
        {children}
      </div>
    </section>
  );
}
