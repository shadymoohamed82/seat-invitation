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
    purposeEn: "Here is your night, coming together.",
    purposeAr: "دي ليلتك، وبتتجهز خطوة خطوة.",
    distinctEn: "who needs you" },
  { id: "guests", anchor: "place-guests", labelKey: "menuGuests",
    purposeEn: "You know exactly who is coming.",
    purposeAr: "عارف بالظبط مين جاي.",
    distinctEn: "who has not answered yet" },
  { id: "invitation", anchor: "place-invitation", labelKey: "menuInvitation",
    purposeEn: "What your guests see — preview it, share it, edit it.",
    purposeAr: "ما يراه ضيوفكم — عاينوه وشاركوه وعدّلوه.",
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
        "AccessRequests",
        ...(caps.hasMeals ? ["MealCounts", "CateringFreeze"] : []),
        "SettingsForm:guests",
      ];
    case "invitation":
      return ["InvitationRoom", "SettingsForm:invitation", "LinksPanel", "TemplatesSection"];
    case "night":
      return caps.hasDoor
        ? ["DoorSetupChecklist", "DoorCredentialPanel", "HostAccessPanel", "PrintSection", "NightReport", "SettingsForm:night"]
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

/** Badges: guests waiting on the host + VIP unseated (Home,
 * where SeatingSections/VipAssign lives — Night is door + team
 * only and absent when the door is off, so a Night badge would
 * lure the organizer to a room with no seating action, or vanish
 * with the ghost room on a hall-without-door occasion). */
export function placeNeedCounts(input: PlaceNeedInput): PlaceNeedCounts {
  const guestsNeedingHost = input.guests.filter(
    (g) => !g.isSample && (g.status === "INVITED" ||
      (g.source === "general" && !g.approved) || Boolean(g.accessRequest)),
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
  invitationLinks: string;
  doorCheckIn: string;
  seatingTitle: string;
}

/**
 * Each room's one quiet next step, in journey order: Home points
 * at whoever needs the host (guests first, then unseated VIPs at
 * #vip in Home itself, else the invitation),
 * Guests hands over to the invitation, the invitation to its
 * links, Night to the door — only when the door exists.
 */
export function placeNextSteps(input: {
  guestsNeed: number;
  vipNeed: number;
  hasDoor: boolean;
  eventId: string;
  labels: PlaceNextStepLabels;
}): Record<DashboardPlaceId, { href: string; label: string } | null> {
  const { labels } = input;
  return {
    home: input.guestsNeed > 0
      ? { href: "#place-guests", label: labels.menuGuests }
      : input.vipNeed > 0
        ? { href: "#vip", label: labels.seatingTitle }
        : { href: "#place-invitation", label: labels.menuInvitation },
    guests: { href: "#place-invitation", label: labels.menuInvitation },
    invitation: { href: "#links", label: labels.invitationLinks },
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
 * Waiting approval is its own named fact — never folded into
 * confirmed, whichever RSVP path the occasion uses. Zero guests
 * is a starting line, not a wall of zeros.
 */
export function homeFactLine(s: HomeFactStats, lang: "en" | "ar"): string {
  if (s.invited === 0 && s.pendingApproval === 0) {
    return lang === "ar"
      ? "لسه مفيش ضيوف — ضيفوا ضيوفكم أو شاركوا رابط الدعوة."
      : "No guests yet — add your guests or share the invitation link.";
  }
  const parts: string[] = lang === "ar"
    ? [`${s.confirmed} شخصًا أكّدوا الحضور`, `${s.pending} شخصًا لسه ما ردّوش`]
    : [`${s.confirmed} people confirmed`, `${s.pending} people haven't replied`];
  if (s.arrived > 0)
    parts.push(lang === "ar" ? `${s.arrived} شخصًا وصلوا` : `${s.arrived} people arrived`);
  if (s.pendingApproval > 0)
    parts.push(lang === "ar"
      ? `${s.pendingApproval} شخصًا مستنيين موافقتكم`
      : `${s.pendingApproval} people waiting for your approval`);
  return parts.join(" · ");
}
