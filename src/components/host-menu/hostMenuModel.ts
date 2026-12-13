/**
 * Host menu — the pure nav model (Details Wave 2 slice 5, Screen M).
 *
 * ONE destinations list drives all three renderings — mobile bottom
 * bar, More sheet, desktop rail — so they can never drift apart.
 * First build is anchor navigation into the dashboard's five groups
 * (slice 3 anchors), no page split:
 *
 *   Overview → Tonight · Guests → Guests & replies ·
 *   Hall → Seating (tables/seats) · Door → Access & setup
 *   (door checklist; the door itself stays its own menu-free page) ·
 *   Templates/Print → Share & print.
 *
 * Settings/Duplicate are the existing routes (host-secret hrefs are
 * injected by the composer, hence `href: null` here); My events is
 * /home. Guest + door surfaces never mount this menu.
 */
export type HostMenuDestinationId =
  | "overview" | "guests" | "hall" | "door" | "more"
  | "settings" | "templates" | "print" | "duplicate" | "my-events";

export type HostMenuPlacement = "bar" | "more" | "rail";

export interface HostMenuDestination {
  id: HostMenuDestinationId;
  labelKey:
    | "menuOverview" | "menuGuests" | "menuHall" | "menuDoor" | "menuMore"
    | "menuSettings" | "menuTemplates" | "menuPrint" | "menuDuplicate"
    | "menuMyEvents";
  /** Anchor/route, or null when the composer injects the href. */
  href: string | null;
  placements: readonly HostMenuPlacement[];
  /** Dashboard group whose scroll-spy state lights this destination. */
  group: "tonight" | "guests" | "seating" | "share" | "access" | null;
}

export const HOST_MENU_DESTINATIONS: readonly HostMenuDestination[] = [
  { id: "overview", labelKey: "menuOverview", href: "#dashboard-tonight", placements: ["bar", "rail"], group: "tonight" },
  { id: "guests", labelKey: "menuGuests", href: "#dashboard-guests", placements: ["bar", "rail"], group: "guests" },
  { id: "hall", labelKey: "menuHall", href: "#dashboard-seating", placements: ["bar", "rail"], group: "seating" },
  { id: "door", labelKey: "menuDoor", href: "#dashboard-access", placements: ["bar", "rail"], group: "access" },
  { id: "more", labelKey: "menuMore", href: null, placements: ["bar"], group: "share" },
  { id: "settings", labelKey: "menuSettings", href: null, placements: ["more", "rail"], group: null },
  { id: "templates", labelKey: "menuTemplates", href: "#dashboard-share", placements: ["more", "rail"], group: "share" },
  { id: "print", labelKey: "menuPrint", href: "#dashboard-share", placements: ["more", "rail"], group: "share" },
  { id: "duplicate", labelKey: "menuDuplicate", href: null, placements: ["more", "rail"], group: null },
  { id: "my-events", labelKey: "menuMyEvents", href: "/home", placements: ["more", "rail"], group: null },
];

export function destinationsFor(
  placement: HostMenuPlacement,
): HostMenuDestination[] {
  return HOST_MENU_DESTINATIONS.filter((d) => d.placements.includes(placement));
}

/** Which bar destination the scroll-spy lights for a dashboard group. */
export function currentDestinationForGroup(
  group: NonNullable<HostMenuDestination["group"]>,
): HostMenuDestinationId {
  const bar = destinationsFor("bar").find((d) => d.group === group);
  return bar ? bar.id : "overview";
}

/** Badge text: zero hides the badge, large counts cap at 99+. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}
