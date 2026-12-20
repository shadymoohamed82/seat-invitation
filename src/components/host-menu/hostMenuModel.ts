/**
 * Host menu — the pure nav model (shape S8, plan §4.2).
 *
 * ONE destinations list drives bar + rail, derived from the
 * dashboard places leaf (dashboardPlaces.ts) so menu and places
 * can never drift: the bar is exactly the visible places
 * (Overview · Guests · Hall · Door · Share, off capabilities
 * absent — confirmation-only has no Door), the rail adds the
 * page/action destinations Settings · Duplicate · My events.
 * Templates/Print are no longer destinations: they are sections
 * inside Share, one label, one place. Guest + door surfaces
 * never mount this menu.
 */
import {
  DASHBOARD_PLACES,
  placeVisible,
  type DashboardPlaceId,
  type PlaceCaps,
} from "@/components/dashboard/dashboardPlaces";

export type HostMenuDestinationId =
  | DashboardPlaceId | "settings" | "duplicate" | "my-events" | "people-access";

export type HostMenuPlacement = "bar" | "rail";

export interface HostMenuDestination {
  id: HostMenuDestinationId;
  labelKey:
    | "menuHome" | "menuGuests" | "menuInvitation" | "menuNight"
    | "menuSettings" | "menuDuplicate" | "menuMyEvents" | "menuPeopleAccess";
  /** Place hash/route, or null when the composer injects the href. */
  href: string | null;
  placements: readonly HostMenuPlacement[];
  /** The place this destination shows, or null for pages/actions. */
  place: DashboardPlaceId | null;
}

const PLACE_DESTINATIONS: HostMenuDestination[] = DASHBOARD_PLACES.map((p) => ({
  id: p.id,
  labelKey: p.labelKey,
  href: `#${p.anchor}`,
  placements: ["bar", "rail"],
  place: p.id,
}));

export const HOST_MENU_DESTINATIONS: readonly HostMenuDestination[] = [
  ...PLACE_DESTINATIONS,
  { id: "people-access", labelKey: "menuPeopleAccess", href: "/team", placements: ["rail"], place: null },
  { id: "settings", labelKey: "menuSettings", href: null, placements: ["rail"], place: null },
  { id: "duplicate", labelKey: "menuDuplicate", href: null, placements: ["rail"], place: null },
  { id: "my-events", labelKey: "menuMyEvents", href: "/home", placements: ["rail"], place: null },
];

export function destinationsFor(
  placement: HostMenuPlacement,
): HostMenuDestination[] {
  return HOST_MENU_DESTINATIONS.filter((d) => d.placements.includes(placement));
}

/** Destinations for this event's capabilities — off places absent. */
export function visibleDestinations(
  placement: HostMenuPlacement,
  caps: PlaceCaps,
): HostMenuDestination[] {
  return destinationsFor(placement).filter(
    (d) => d.place === null || placeVisible(d.place, caps),
  );
}

/** Badge text: zero hides the badge, large counts cap at 99+. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}
