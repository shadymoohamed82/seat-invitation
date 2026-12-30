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
  CalendarDays, Copy, Home, MailOpen, MoonStar,
  Settings, Users, UserCog, type LucideIcon,
} from "lucide-react";
import { useLang } from "@/components/LanguageProvider";
import ArchMark from "@/components/design/ArchMark";
import FrameNavItem from "@/components/design/FrameNavItem";
import { formatNeedsCount } from "@/lib/i18n-client";
import type {
  DashboardPlaceId, PlaceCaps, PlaceNeedCounts,
} from "@/components/dashboard/dashboardPlaces";
import {
  badgeLabel, visibleDestinations,
  type HostMenuDestination, type HostMenuDestinationId,
} from "./hostMenuModel";

const ICONS: Record<HostMenuDestinationId, LucideIcon> = {
  home: Home, guests: Users, invitation: MailOpen, night: MoonStar,
  settings: Settings, duplicate: Copy, "my-events": CalendarDays, "people-access": UserCog,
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
      <span className="absolute bg-[var(--vivid)] text-[var(--vivid-ink)] -top-1.5 end-0 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-5">
        <span aria-hidden>{label}</span>
        <span className="sr-only">
          {formatNeedsCount(needs[place], dict.dashGroupNeedsOne, dict.dashGroupNeeds)}
        </span>
      </span>
    );
  };

  const itemClass = (active: boolean) =>
    `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
      active ? "text-[var(--vivid)]" : "text-[var(--scene-deep-muted)]"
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
        className="fixed inset-y-0 start-0 z-50 hidden w-64 flex-col border-e border-[color-mix(in_srgb,var(--vivid)_35%,transparent)] bg-[var(--scene-deep)] px-3 py-5 print:hidden lg:flex">
        <p className="flex min-h-11 items-center gap-2 px-3 text-[var(--scene-deep-ink)]">
          <ArchMark />
          <span className="flex min-w-0 flex-col">
            <span className="chrome-title truncate text-lg">{eventName}</span>
            <span className="text-xs font-semibold font-semibold text-[var(--scene-deep-muted)]">{dict.menuLabel}</span>
          </span>
        </p>
        {/* Simplify1: no command palette — the rail list below is
            the one way to every destination it used to repeat. */}
        <div className="mt-5 flex flex-col gap-1">
          {railPlaces.map(railItem)}
          <div aria-hidden="true" className="my-2 border-t border-[color-mix(in_srgb,var(--vivid)_25%,transparent)]" />
          {railActions.map(railItem)}
        </div>
        <div className="mt-auto border-t border-[color-mix(in_srgb,var(--vivid)_25%,transparent)] pt-3">
          {railItem(myEvents)}
        </div>
      </nav>

      <nav aria-label={dict.menuLabel}
        className="host-menu-bar fixed inset-x-0 bottom-0 z-50 flex border-t pb-[env(safe-area-inset-bottom)] border-[color-mix(in_srgb,var(--vivid)_35%,transparent)] bg-[var(--scene-deep)] print:hidden lg:hidden">
        {visibleDestinations("bar", caps).map(barItem)}
      </nav>
    </>
  );
}
