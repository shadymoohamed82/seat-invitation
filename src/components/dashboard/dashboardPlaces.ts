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
  purposeEn: string;
  purposeAr: string;
  distinctEn: string;
}

export const DASHBOARD_PLACES: readonly DashboardPlaceDef[] = [
  { id: "home", anchor: "place-home", labelKey: "menuHome",
    purposeEn: "Where your occasion stands.",
    purposeAr: "دي صورة مناسبتكم دلوقتي.",
    distinctEn: "who needs you" },
  { id: "guests", anchor: "place-guests", labelKey: "menuGuests",
    purposeEn: "You know exactly who is coming.",
    purposeAr: "عارفين بالظبط مين جاي.",
    distinctEn: "who has not answered yet" },
  { id: "invitation", anchor: "place-invitation", labelKey: "menuInvitation",
    purposeEn: "This is exactly what your guests see.",
    purposeAr: "ده بالظبط اللي ضيوفكم بيشوفوه.",
    distinctEn: "the invitation itself" },
  { id: "night", anchor: "place-night", labelKey: "menuNight",
    purposeEn: "Calm control before the doors open.",
    purposeAr: "هدوء وسيطرة قبل ما الأبواب تفتح.",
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
      return [
        "ExceptionInbox", "StatsSection", "RoomDoors",
        ...(caps.hasHall ? ["HallMapSection"] : []),
        ...(caps.hasSeating ? ["SeatingSections"] : []),
        // Cohesion22: capability choices are one quiet Home row
        // (spec §5a), never a banner above the guest list; the
        // after-night report is Home when there is no Night room.
        ...(!caps.hasDoor ? ["OptionalNightSettings", "PrintSection", "NightReport"] : []),
        "SettingsForm:home",
      ];
    case "guests":
      return [
        "GuestManager", "ApprovalQueue", "SendQueue",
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
    guests: { href: "#place-invitation", label: labels.menuInvitation },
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
export function homeFactLine(s: HomeFactStats, lang: "en" | "ar"): string {
  if (s.invited === 0 && s.pendingApproval === 0) {
    return lang === "ar"
      ? "لسه مفيش ضيوف — ضيفوا ضيوفكم أو شاركوا رابط الدعوة."
      : "No guests yet — add your guests or share the invitation link.";
  }
  // Parts reconcile to invited (confirmed + awaiting + declined);
  // a zero part is omitted, never a "0 people" wall — an event whose
  // only people wait for approval, or where everyone declined, must
  // not read as 0 confirmed / 0 awaiting. Approval itself stays
  // named once, in Needs-you.
  const people = (n: number, en1: string, enN: string, ar1: string, arN: string) =>
    lang === "ar" ? (n === 1 ? ar1 : `${n} ${arN}`) : (n === 1 ? en1 : `${n} ${enN}`);
  const parts: string[] = [];
  if (s.confirmed > 0) parts.push(people(s.confirmed,
    "1 person confirmed", "people confirmed",
    "شخص واحد أكّد الحضور", "شخصًا أكّدوا الحضور"));
  if (s.pending > 0) parts.push(people(s.pending,
    "1 person hasn't replied", "people haven't replied",
    "شخص واحد لسه ما ردّش", "شخصًا لسه ما ردّوش"));
  if (s.declined > 0) parts.push(people(s.declined,
    "1 person can't come", "people can't come",
    "شخص واحد اعتذر", "شخصًا اعتذروا"));
  if (s.arrived > 0) parts.push(people(s.arrived,
    "1 person arrived", "people arrived",
    "شخص واحد وصل", "شخصًا وصلوا"));
  if (parts.length === 0) {
    return lang === "ar" ? "لسه محدش أكّد الحضور." : "No one has confirmed yet.";
  }
  return parts.join(" · ");
}
