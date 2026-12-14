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
import Link from "next/link";
import {
  Armchair, CalendarDays, Copy, DoorOpen, Ellipsis, LayoutGrid,
  LayoutTemplate, Printer, Settings, Users, X, type LucideIcon,
} from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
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
}: {
  eventName: string;
  settingsHref: string;
  duplicateHref: string;
  /** Same count as the Guests group badge (dashboardGroups). */
  guestsNeed: number;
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

  const barItem = (d: HostMenuDestination) => {
    const Icon = ICONS[d.id];
    const active = current === d.id;
    const inner = (
      <>
        <span className="relative">
          <Icon aria-hidden size={22} />
          {d.id === "guests" && badgeEl}
        </span>
        <span className="text-[11px] font-semibold leading-tight">{dict[d.labelKey]}</span>
      </>
    );
    const cls = `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 ${itemClass(active)}`;
    return d.id === "more" ? (
      <button key={d.id} ref={moreRef} type="button" className={cls}
        aria-haspopup="dialog" aria-expanded={sheetOpen}
        aria-current={active ? "true" : undefined}
        onClick={() => setSheetOpen(true)}>
        {inner}
      </button>
    ) : (
      <a key={d.id} href={hrefOf(d)} className={cls}
        aria-current={active ? "true" : undefined}
        onClick={() => setCurrent(d.id)}>
        {inner}
      </a>
    );
  };

  const railItem = (d: HostMenuDestination) => {
    const Icon = ICONS[d.id];
    const active = d.group !== null && current === currentDestinationForGroup(d.group)
      && (d.placements.includes("bar") || d.id === "templates" || d.id === "print");
    const cls = `host-rail-item flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold ${active ? "host-rail-item-on" : ""} ${itemClass(active)}`;
    const inner = (
      <>
        <span className="relative shrink-0">
          <Icon aria-hidden size={20} />
          {d.id === "guests" && badgeEl}
        </span>
        <span className="truncate">{dict[d.labelKey]}</span>
      </>
    );
    return hrefOf(d).startsWith("#") ? (
      <a key={d.id} href={hrefOf(d)} className={cls}
        aria-current={active ? "true" : undefined}
        onClick={() => d.group && setCurrent(currentDestinationForGroup(d.group))}>
        {inner}
      </a>
    ) : (
      <Link key={d.id} href={hrefOf(d)} className={cls}>{inner}</Link>
    );
  };

  const rail = destinationsFor("rail");
  const sheetRow = (d: HostMenuDestination) => {
    const Icon = ICONS[d.id];
    const active = d.group === "share" && current === "more";
    const cls = `flex min-h-[52px] w-full items-center gap-3 px-5 text-base font-semibold ${itemClass(active)}`;
    const inner = (<><Icon aria-hidden size={20} /><span>{dict[d.labelKey]}</span></>);
    return hrefOf(d).startsWith("#") ? (
      <a key={d.id} href={hrefOf(d)} className={cls}
        aria-current={active ? "true" : undefined}
        onClick={() => { setCurrent("more"); setSheetOpen(false); }}>
        {inner}
      </a>
    ) : (
      <Link key={d.id} href={hrefOf(d)} className={cls} onClick={() => setSheetOpen(false)}>
        {inner}
      </Link>
    );
  };

  return (
    <>
      {/* Desktop rail — inline-start, so RTL puts it on the right. */}
      <nav aria-label={dict.menuLabel}
        className="fixed inset-y-0 start-0 z-50 hidden w-64 flex-col border-e border-[var(--gold-hairline-strong)] bg-[var(--night)] px-3 py-5 print:hidden lg:flex">
        <p className="font-serif truncate px-3 text-lg font-semibold text-[var(--brand-ivory)]">
          {eventName}
        </p>
        <div className="mt-5 px-1">
          <CommandPalette variant="rail" settingsHref={settingsHref} duplicateHref={duplicateHref} />
        </div>
        <div className="flex flex-col gap-1">
          {rail.slice(0, -1).map(railItem)}
        </div>
        <div className="mt-auto border-t border-[var(--gold-hairline)] pt-3">
          {railItem(rail[rail.length - 1])}
        </div>
      </nav>

      {/* Mobile / tablet bottom bar. */}
      <nav aria-label={dict.menuLabel}
        className="host-menu-bar fixed inset-x-0 bottom-0 z-50 flex border-t border-[var(--gold-hairline-strong)] bg-[var(--night)] print:hidden lg:hidden">
        {destinationsFor("bar").map(barItem)}
      </nav>

      {/* More sheet — native dialog: top layer, Esc, inert backdrop. */}
      <dialog ref={sheetRef} aria-label={dict.menuMore}
        className="host-menu-sheet print:hidden"
        onClose={() => { setSheetOpen(false); moreRef.current?.focus(); }}
        onClick={(e) => { if (e.target === sheetRef.current) setSheetOpen(false); }}>
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <p className="font-serif text-lg font-semibold text-[var(--brand-ivory)]">
            {dict.menuMore}
          </p>
          <button type="button" aria-label={dict.menuClose}
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-full ${itemClass(false)}`}
            onClick={() => setSheetOpen(false)}>
            <X aria-hidden size={20} />
          </button>
        </div>
        <CommandPalette variant="sheet" settingsHref={settingsHref} duplicateHref={duplicateHref} />
        <div className="pb-2">{destinationsFor("more").map(sheetRow)}</div>
      </dialog>
    </>
  );
}
