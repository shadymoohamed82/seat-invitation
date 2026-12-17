"use client";

/**
 * Host menu (Details Wave 2 slice 5, Screen M) — hand-built, no
 * dependency (Vaul is unmaintained; research slice-2 §3).
 *
 * One nav model (hostMenuModel.ts), three renderings:
 * - below lg: fixed bottom bar, black + hairline gold top,
 *   icon+label Overview · Guests · Hall · Door · More;
 * - More opens a native <dialog> bottom sheet (top layer above the
 *   AI robot, Esc/backdrop close, focus returns to More) with
 *   52px rows, current destination gold;
 * - lg and up: slim rail at inline-start (RTL mirrors to the
 *   right), event name top, My events bottom.
 *
 * Anchors only into the dashboard groups — following one opens the
 * group (slice 3 click handling). Scroll-spy lights the current
 * destination. The Guests badge is the same need count as the
 * Guests group badge, so bar and group can never disagree.
 * Guest + door pages never mount this (locked); print hides it.
 * The AI robot floats above the bar via hasBottomBar registration
 * + the --host-bar-h token in globals.css.
 */
import { useEffect, useRef, useState } from "react";
import {
  Armchair, CalendarDays, Copy, DoorOpen, Ellipsis, LayoutGrid,
  LayoutTemplate, Printer, Settings, Users, X, type LucideIcon,
} from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
import FrameNavItem from "@/components/design/FrameNavItem";
import CommandPalette from "./CommandPalette";
import { formatNeedsCount } from "@/lib/i18n-client";
import {
  badgeLabel, currentDestinationForGroup, destinationsFor,
  type HostMenuDestination, type HostMenuDestinationId,
} from "./hostMenuModel";

const ICONS: Record<HostMenuDestinationId, LucideIcon> = {
  overview: LayoutGrid, guests: Users, hall: Armchair, door: DoorOpen,
  more: Ellipsis, settings: Settings, templates: LayoutTemplate,
  print: Printer, duplicate: Copy, "my-events": CalendarDays,
};

const GROUPS = ["tonight", "guests", "seating", "share", "access"] as const;

export default function HostMenu({
  eventName,
  settingsHref,
  duplicateHref,
  guestsNeed,
  hasSeating,
}: {
  eventName: string;
  settingsHref: string;
  duplicateHref: string;
  /** Same count as the Guests group badge (dashboardGroups). */
  guestsNeed: number;
  /** Persona-true: no hall/seating chosen, no seating destination —
      an off feature leaves no ghost step (confirmation-only wedding). */
  hasSeating: boolean;
}) {
  const { dict } = useLang();
  const [current, setCurrent] = useState<HostMenuDestinationId>("overview");
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  // Scroll-spy: the group crossing a band near the top is current.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const group = entry.target.id.replace("dashboard-", "");
          if ((GROUPS as readonly string[]).includes(group)) {
            setCurrent(currentDestinationForGroup(group as (typeof GROUPS)[number]));
          }
        }
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const group of GROUPS) {
      const el = document.getElementById(`dashboard-${group}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    if (sheetOpen && !sheet.open) sheet.showModal();
    if (!sheetOpen && sheet.open) sheet.close();
  }, [sheetOpen]);

  const hrefOf = (d: HostMenuDestination): string =>
    d.href ?? (d.id === "settings" ? settingsHref : duplicateHref);

  const badge = badgeLabel(guestsNeed);
  const badgeEl = badge && (
    <span className="bg-gold-solid absolute -top-1.5 end-0 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-5">
      <span aria-hidden>{badge}</span>
      <span className="sr-only">
        {formatNeedsCount(guestsNeed, dict.dashGroupNeedsOne, dict.dashGroupNeeds)}
      </span>
    </span>
  );

  const itemClass = (active: boolean) =>
    `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
      active ? "text-[var(--brand-gold-light)]" : "text-[var(--brand-ivory)] opacity-75"
    }`;

  // A section is named by the heading you land on (Tonight /
  // Guests & replies / Seating / Access & setup), never a second
  // vocabulary ("Hall", "Door") for the same place. The short
  // menu word survives only where space forces it: the mobile
  // bar, with the full heading as its spoken name.
  const GROUP_LABEL = {
    tonight: dict.dashGroupTonight, guests: dict.dashGroupGuests,
    seating: dict.dashGroupSeating, share: dict.dashGroupShare,
    access: dict.dashGroupAccess,
  } as const;
  const fullLabel = (d: HostMenuDestination) =>
    d.group && d.id !== "more" && d.id !== "print" ? GROUP_LABEL[d.group] : dict[d.labelKey];
  const hintOf = (d: HostMenuDestination) =>
    fullLabel(d) !== dict[d.labelKey] ? dict[d.labelKey] : undefined;

  const barItem = (d: HostMenuDestination) => (
    <FrameNavItem
      key={d.id}
      variant="bar"
      href={d.id === "more" ? undefined : hrefOf(d)}
      label={dict[d.labelKey]}
      ariaLabel={fullLabel(d) !== dict[d.labelKey] ? fullLabel(d) : undefined}
      Icon={ICONS[d.id]}
      active={current === d.id}
      badge={d.id === "guests" ? badgeEl : undefined}
      className={itemClass(current === d.id)}
      buttonRef={d.id === "more" ? moreRef : undefined}
      ariaHaspopup={d.id === "more" ? "dialog" : undefined}
      ariaExpanded={d.id === "more" ? sheetOpen : undefined}
      onClick={() => (d.id === "more" ? setSheetOpen(true) : setCurrent(d.id))}
    />
  );

  const railItem = (d: HostMenuDestination) => {
    // Print shares the Share anchor but is an action, not the
    // section you are in — only Templates lights for Share, so
    // exactly one rail item is ever lit.
    const active = d.group !== null && current === currentDestinationForGroup(d.group)
      && (d.placements.includes("bar") || d.id === "templates");
    return (
      <FrameNavItem
        key={d.id}
        variant="rail"
        href={hrefOf(d)}
        label={fullLabel(d)}
        hint={hintOf(d)}
        Icon={ICONS[d.id]}
        active={active}
        badge={d.id === "guests" ? badgeEl : undefined}
        className={itemClass(active)}
        onClick={hrefOf(d).startsWith("#") && d.group
          ? () => setCurrent(currentDestinationForGroup(d.group!))
          : undefined}
      />
    );
  };

  const visible = (d: HostMenuDestination) => hasSeating || d.id !== "hall";
  const rail = destinationsFor("rail").filter(visible);
  const railSections = rail.filter((d) => d.group !== null && d.id !== "templates" && d.id !== "print");
  const railActions = rail.filter((d) => !railSections.includes(d) && d.id !== "my-events");
  const sheetRow = (d: HostMenuDestination) => {
    const active = d.id === "templates" && current === "more";
    return (
      <FrameNavItem
        key={d.id}
        variant="sheet"
        href={hrefOf(d)}
        label={fullLabel(d)}
        hint={hintOf(d)}
        Icon={ICONS[d.id]}
        active={active}
        className={itemClass(active)}
        onClick={() => {
          if (hrefOf(d).startsWith("#")) setCurrent("more");
          setSheetOpen(false);
        }}
      />
    );
  };

  return (
    <>
      {/* Desktop rail — inline-start, so RTL puts it on the right. */}
      <nav aria-label={dict.menuLabel}
        className="fixed inset-y-0 start-0 z-50 hidden w-64 flex-col border-e border-[var(--gold-hairline-strong)] bg-[var(--night)] px-3 py-5 print:hidden lg:flex">
        <p className="flex min-h-11 items-center gap-2 px-3 text-[var(--brand-ivory)]">
          <ArchMark />
          <span className="flex min-w-0 flex-col">
            <span className="font-serif truncate text-lg font-semibold">{eventName}</span>
            <span className="text-xs font-semibold uppercase tracking-wide opacity-70">{dict.menuLabel}</span>
          </span>
        </p>
        <div className="mt-5 px-1">
          <CommandPalette variant="rail" settingsHref={settingsHref} duplicateHref={duplicateHref} />
        </div>
        <div className="flex flex-col gap-1">
          {railSections.map(railItem)}
          {/* Sections on this page above; pages & actions below. */}
          <div aria-hidden="true" className="my-2 border-t border-[var(--gold-hairline)]" />
          {railActions.map(railItem)}
        </div>
        <div className="mt-auto border-t border-[var(--gold-hairline)] pt-3">
          {railItem(rail[rail.length - 1])}
        </div>
      </nav>

      {/* Mobile / tablet bottom bar. */}
      <nav aria-label={dict.menuLabel}
        className="host-menu-bar fixed inset-x-0 bottom-0 z-50 flex border-t border-[var(--gold-hairline-strong)] bg-[var(--night)] print:hidden lg:hidden">
        {destinationsFor("bar").filter(visible).map(barItem)}
      </nav>

      {/* More sheet — native dialog: top layer, Esc, inert backdrop. */}
      <dialog ref={sheetRef} aria-label={dict.menuMore}
        className="host-menu-sheet print:hidden"
        onClose={() => { setSheetOpen(false); moreRef.current?.focus(); }}
        onClick={(e) => { if (e.target === sheetRef.current) setSheetOpen(false); }}>
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <p className="flex min-w-0 flex-col text-[var(--brand-ivory)]">
            <span className="font-serif truncate text-lg font-semibold">{eventName}</span>
            <span className="text-xs font-semibold uppercase tracking-wide opacity-70">{dict.menuLabel}</span>
          </p>
          <button type="button" aria-label={dict.menuClose}
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-full motion-reduce:transition-none ${itemClass(false)}`}
            onClick={() => setSheetOpen(false)}>
            <X aria-hidden size={20} />
          </button>
        </div>
        <CommandPalette variant="sheet" settingsHref={settingsHref} duplicateHref={duplicateHref} />
        <div className="pb-2">
          {/* Back to all my events first — never buried last. */}
          {destinationsFor("more").filter((d) => d.id === "my-events").map(sheetRow)}
          <div aria-hidden="true" className="mx-5 my-1 border-t border-[var(--gold-hairline)]" />
          {destinationsFor("more").filter((d) => d.id !== "my-events").map(sheetRow)}
        </div>
      </dialog>
    </>
  );
}
