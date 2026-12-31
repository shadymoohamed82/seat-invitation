/**
 * Organizer rooms (P3) — the pure leaf, single source.
 *
 *   Home · Guests · Invitation · Night
 *
 * Home = occasion home (stage, one Needs-you, room doors, the
 * hall when there is one). Guests owns reply counts and meals.
 * Night exists ONLY when the door is ON — hall-only and
 * confirmation-only occasions are complete with three rooms and
 * no Night ghost anywhere (rooms, bottom bar, rail). Capability
 * follows DATA, never the type label.
 * Legacy hashes (place-overview/share/hall/door, section anchors)
 * land in their room so old links keep working.
 */
import type { GuestView } from "@/lib/types";
import { isWaitingApproval } from "@/lib/shared/host-needs";
import {
  SETTINGS_ROOMS,
  roomForSettingsHash,
} from "@/components/settings/settingsGroups";

export type DashboardPlaceId = "home" | "guests" | "invitation" | "night";

export interface PlaceCaps {
  hasHall: boolean;
  hasSeating: boolean;
  hasDoor: boolean;
  hasMeals: boolean;
}

export interface DashboardPlaceDef {
  id: DashboardPlaceId;
  anchor: string;
  labelKey: "menuHome" | "menuGuests" | "menuInvitation" | "menuNight";
  /** Dictionary key — copy never lives as bilingual literals here. */
  purposeKey: "placePurposeHome" | "placePurposeGuests" | "placePurposeInvitation" | "placePurposeNight";
  distinctEn: string;
}

export const DASHBOARD_PLACES: readonly DashboardPlaceDef[] = [
  { id: "home", anchor: "place-home", labelKey: "menuHome",
    purposeKey: "placePurposeHome",
    distinctEn: "who needs you" },
  { id: "guests", anchor: "place-guests", labelKey: "menuGuests",
    purposeKey: "placePurposeGuests",
    distinctEn: "who has not answered yet" },
  { id: "invitation", anchor: "place-invitation", labelKey: "menuInvitation",
    purposeKey: "placePurposeInvitation",
    distinctEn: "the invitation itself" },
  { id: "night", anchor: "place-night", labelKey: "menuNight",
    purposeKey: "placePurposeNight",
    distinctEn: "ready for the night" },
];

export function nightVisible(caps: PlaceCaps): boolean {
  return caps.hasDoor;
}

export function placeVisible(id: DashboardPlaceId, caps: PlaceCaps): boolean {
  return id === "night" ? nightVisible(caps) : true;
}

export function visiblePlaces(caps: PlaceCaps): DashboardPlaceDef[] {
  return DASHBOARD_PLACES.filter((p) => placeVisible(p.id, caps));
}

/** Section names per room, render order; exactly-once tested.
 * Hall/seats live Home, meals live Guests, Night is the door. */
export function sectionsForPlace(id: DashboardPlaceId, caps: PlaceCaps): string[] {
  switch (id) {
    case "home":
      // Rebuild38: Today = verdict, Needs-you, one primary, then
      // hall/seating behind ONE fold. Room-door cards deleted —
      // the bottom bar / rail is the one way between rooms.
      return [
        "ExceptionInbox", "StatsSection",
        ...(caps.hasHall || caps.hasSeating ? ["HallSeatingFold"] : []),
        ...(caps.hasHall ? ["HallMapSection"] : []),
        ...(caps.hasSeating ? ["SeatingSections"] : []),
        // Cohesion22: capability choices are one quiet Home row
        // (spec §5a), never a banner above the guest list; the
        // after-night report is Home when there is no Night room.
        ...(!caps.hasDoor ? ["OptionalNightSettings", "PrintSection", "NightReport"] : []),
        "SettingsForm:home",
      ];
    case "guests":
      // Rebuild38: ONE guest operating surface — seat-request
      // strip (only when it exists), the list with Add beside
      // search and send/remind/approve on the row, meals as one
      // strip, settings last behind More. No second send queue.
      return [
        "ApprovalQueue", "GuestManager",
        ...(caps.hasMeals ? ["MealCounts", "CateringFreeze"] : []),
        "SettingsForm:guests",
      ];
    case "invitation":
      // Design40 S3 share-first: preview, then share, then the
      // editor behind More. No template storefront inside a live
      // occasion — changing design lives in Edit/the studio.
      return ["InvitationRoom", "LinksPanel", "SettingsForm:invitation"];
    case "night":
      return caps.hasDoor
        ? ["DoorCredentialPanel", "DoorSetupChecklist", "HostAccessPanel", "PrintSection", "NightReport", "SettingsForm:night"]
        : [];
  }
}

const ANCHOR_PLACE: Record<string, DashboardPlaceId> = {
  "place-overview": "home", "place-share": "invitation",
  "place-hall": "home", "place-door": "night",
  "dashboard-tonight": "home", "dashboard-guests": "guests",
  "dashboard-seating": "home", "dashboard-share": "invitation",
  "dashboard-access": "night", "exception-inbox": "home",
  meals: "guests", "seat-requests": "guests", "non-responders": "guests",
  "access-requests": "guests",
  // Cohesion: NightReport is Night (door on) XOR Home (doorless
  // invisible-place fallback) — never Guests, where it is absent.
  "night-report": "night",
  vip: "home", swap: "home", links: "invitation",
  "night-pin": "night", "print-plan": "night", "print-cards": "night", "print-pack": "night",
};

export function placeForHash(hash: string): DashboardPlaceId | null {
  const id = hash.replace(/^#/, "");
  if (!id) return null;
  const place = DASHBOARD_PLACES.find((p) => p.anchor === id);
  if (place) return place.id;
  // Transform4: every settings anchor opens its home room.
  if (id.startsWith("settings-")) return roomForSettingsHash(hash);
  return ANCHOR_PLACE[id] ?? null;
}

export { SETTINGS_ROOMS };

export interface PlaceNeedInput {
  guests: (Pick<GuestView, "status" | "source" | "approved" | "accessRequest" | "mode" | "seats"> & { isSample?: boolean })[];
  seatRequests: number;
  hasSeating: boolean;
}

export type PlaceNeedCounts = Record<DashboardPlaceId, number>;

/** Badges count ACTIONABLE items only (Design40 S1): people
 * waiting for approval, access requests, seat requests, VIP
 * unseated (Home,
 * where SeatingSections/VipAssign lives — Night is door + team
 * only and absent when the door is off, so a Night badge would
 * lure the organizer to a room with no seating action, or vanish
 * with the ghost room on a hall-without-door occasion). */
export function placeNeedCounts(input: PlaceNeedInput): PlaceNeedCounts {
  // A plain non-responder is a fact (Home fact line), not an
  // action — badging every INVITED guest made the badge almost
  // never zero, so it stopped meaning "act now".
  const guestsNeedingHost = input.guests.filter(
    (g) => !g.isSample && (g.status === "PENDING_APPROVAL" ||
      isWaitingApproval(g) ||
      (Boolean(g.accessRequest) && g.status !== "DECLINED")),
  ).length;
  const vipUnseated = input.hasSeating
    // DECLINED excluded: unseatedGuests cannot seat them, so
    // counting them badges an unactionable ghost (F7).
    ? input.guests.filter((g) => !g.isSample && g.status !== "DECLINED" && g.mode === "assigned" && g.seats.length === 0).length
    : 0;
  return {
    home: vipUnseated,
    guests: guestsNeedingHost + (input.hasSeating ? input.seatRequests : 0),
    invitation: 0,
    night: 0,
  };
}

export interface PlaceNextStepLabels {
  menuGuests: string;
  menuInvitation: string;
  shareInvitation: string;
  homeOpenDoor: string;
  homeSeeReport: string;
  doorCheckIn: string;
}

/**
 * Each room's ONE next step (Design40 template). Home's is the
 * gold primary, phase-aware: share before, open the door during
 * (door occasions), the report after; a doorless occasion during
 * points at Guests & replies. Needs (approval/VIP/seats) are
 * Needs-you rows above it, never a competing header link.
 * Invitation's primary is the sticky Share inside the room, so
 * its header carries no second voice. Night keeps the door lane
 * (S4 turns it into the readiness primary), only with a door.
 */
export function placeNextSteps(input: {
  phase: "before" | "during" | "after";
  hasDoor: boolean;
  eventId: string;
  labels: PlaceNextStepLabels;
}): Record<DashboardPlaceId, { href: string; label: string } | null> {
  const { labels } = input;
  return {
    home:
      input.phase === "after"
        ? { href: "#night-report", label: labels.homeSeeReport }
        : input.phase === "during" && input.hasDoor
          ? { href: `/door?event=${input.eventId}`, label: labels.homeOpenDoor }
          : input.phase === "during"
            ? { href: "#place-guests", label: labels.menuGuests }
            : { href: "#links", label: labels.shareInvitation },
    guests: null,
    invitation: null,
    night: input.hasDoor
      ? { href: `/door?event=${input.eventId}`, label: labels.doorCheckIn }
      : null,
  };
}

export interface HomeFactStats {
  invited: number; confirmed: number; pending: number;
  declined: number; arrived: number; pendingApproval: number;
}

/**
 * Home's one fact line (spec §2): the operational picture at a
 * glance, people with units, from approved-only server stats.
 * Waiting approval is named once, as a Needs-you row — never
 * folded into confirmed and never repeated in this line. Zero guests
 * is a starting line, not a wall of zeros.
 */
export interface HomeFactLabels {
  factNoGuests: string;
  factConfirmedOne: string; factConfirmedMany: string;
  factPendingOne: string; factPendingMany: string;
  factDeclinedOne: string; factDeclinedMany: string;
  factArrivedOne: string; factArrivedMany: string;
  factNoneConfirmed: string;
}

export function homeFactLine(s: HomeFactStats, labels: HomeFactLabels): string {
  if (s.invited === 0 && s.pendingApproval === 0) return labels.factNoGuests;
  // Parts reconcile to invited (confirmed + awaiting + declined);
  // a zero part is omitted, never a "0 people" wall. Approval
  // itself stays named once, in Needs-you.
  const people = (n: number, one: string, many: string) =>
    n === 1 ? one : many.replace("{count}", String(n));
  const parts: string[] = [];
  if (s.confirmed > 0) parts.push(people(s.confirmed, labels.factConfirmedOne, labels.factConfirmedMany));
  if (s.pending > 0) parts.push(people(s.pending, labels.factPendingOne, labels.factPendingMany));
  if (s.declined > 0) parts.push(people(s.declined, labels.factDeclinedOne, labels.factDeclinedMany));
  if (s.arrived > 0) parts.push(people(s.arrived, labels.factArrivedOne, labels.factArrivedMany));
  if (parts.length === 0) return labels.factNoneConfirmed;
  return parts.join(" · ");
}
