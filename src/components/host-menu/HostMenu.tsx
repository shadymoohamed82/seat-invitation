"use client";

/**
 * Host menu (shape S8) — one nav model (hostMenuModel.ts, derived
 * from dashboardPlaces.ts), two renderings:
 * - below lg: fixed bottom bar = exactly the visible places
 *   (Overview · Guests · Hall · Door · Share; off capabilities
 *   absent, so confirmation-only shows no Door ghost);
 * - lg and up: slim rail at inline-start (RTL mirrors), places,
 *   then Settings/Duplicate, My events bottom.
 * Active place comes from the composer (hash-driven panel), never
 * scroll-spy. Badges are the same need counts as the place
 * headers. Settings/Duplicate/My events stay reachable on phones
 * through the dashboard header pills + back link — no More sheet.
 * Guest + door pages never mount this; print hides it.
 */
import {
  Armchair, CalendarDays, Copy, DoorOpen, LayoutGrid,
  Settings, Share2, Users, type LucideIcon,
} from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
import FrameNavItem from "@/components/design/FrameNavItem";
import CommandPalette from "./CommandPalette";
import { formatNeedsCount } from "@/lib/i18n-client";
import type {
  DashboardPlaceId, PlaceCaps, PlaceNeedCounts,
} from "@/components/dashboard/dashboardPlaces";
import {
  badgeLabel, visibleDestinations,
  type HostMenuDestination, type HostMenuDestinationId,
} from "./hostMenuModel";

const ICONS: Record<HostMenuDestinationId, LucideIcon> = {
  overview: LayoutGrid, guests: Users, hall: Armchair, door: DoorOpen,
  share: Share2, settings: Settings, duplicate: Copy, "my-events": CalendarDays,
};

export default function HostMenu({
  eventName,
  settingsHref,
  duplicateHref,
  needs,
  caps,
  activePlace,
}: {
  eventName: string;
  settingsHref: string;
  duplicateHref: string;
  /** Same counts as the place-header badges (dashboardPlaces). */
  needs: PlaceNeedCounts;
  caps: PlaceCaps;
  activePlace: DashboardPlaceId;
}) {
  const { dict } = useLang();
  const hrefOf = (d: HostMenuDestination): string =>
    d.href ?? (d.id === "settings" ? settingsHref : duplicateHref);

  const badgeEl = (place: DashboardPlaceId | null) => {
    if (!place) return undefined;
    const label = badgeLabel(needs[place]);
    if (!label) return undefined;
    return (
      <span className="bg-gold-solid absolute -top-1.5 end-0 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-5">
        <span aria-hidden>{label}</span>
        <span className="sr-only">
          {formatNeedsCount(needs[place], dict.dashGroupNeedsOne, dict.dashGroupNeeds)}
        </span>
      </span>
    );
  };

  const itemClass = (active: boolean) =>
    `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
      active ? "text-[var(--brand-gold-light)]" : "text-[var(--brand-ivory)] opacity-75"
    }`;

  const barItem = (d: HostMenuDestination) => (
    <FrameNavItem
      key={d.id}
      variant="bar"
      href={hrefOf(d)}
      label={dict[d.labelKey]}
      Icon={ICONS[d.id]}
      active={activePlace === d.place}
      badge={badgeEl(d.place)}
      className={itemClass(activePlace === d.place)}
    />
  );

  const railItem = (d: HostMenuDestination) => {
    const active = d.place !== null && activePlace === d.place;
    return (
      <FrameNavItem
        key={d.id}
        variant="rail"
        href={hrefOf(d)}
        label={dict[d.labelKey]}
        Icon={ICONS[d.id]}
        active={active}
        badge={badgeEl(d.place)}
        className={itemClass(active)}
      />
    );
  };

  const rail = visibleDestinations("rail", caps);
  const railPlaces = rail.filter((d) => d.place !== null);
  const railActions = rail.filter((d) => d.place === null && d.id !== "my-events");
  const myEvents = rail.find((d) => d.id === "my-events")!;

  return (
    <>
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
          <CommandPalette variant="rail" settingsHref={settingsHref} duplicateHref={duplicateHref} caps={caps} />
        </div>
        <div className="flex flex-col gap-1">
          {railPlaces.map(railItem)}
          <div aria-hidden="true" className="my-2 border-t border-[var(--gold-hairline)]" />
          {railActions.map(railItem)}
        </div>
        <div className="mt-auto border-t border-[var(--gold-hairline)] pt-3">
          {railItem(myEvents)}
        </div>
      </nav>

      <nav aria-label={dict.menuLabel}
        className="host-menu-bar fixed inset-x-0 bottom-0 z-50 flex border-t border-[var(--gold-hairline-strong)] bg-[var(--night)] print:hidden lg:hidden">
        {visibleDestinations("bar", caps).map(barItem)}
      </nav>
    </>
  );
}
