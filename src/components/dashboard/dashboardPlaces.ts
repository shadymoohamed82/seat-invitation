/**
 * Dashboard places — the pure leaf (shape S8, plan §1.7/§4.2).
 *
 * The menu promised five places and the page delivered one anchor
 * scroll (Tonight/Guests/Seating/Share&print/Access, Templates and
 * Print both pointing at Share). Now the five places are real:
 *
 *   Overview · Guests · Hall · Door · Share
 *
 * This leaf is the SINGLE source: place order/labels/anchors,
 * which sections live where, which places exist for a capability
 * combination, the need counts behind badges, and where every
 * legacy hash lands. The host menu derives its destinations from
 * here; rendering lives in DashboardPlace.tsx; composition stays
 * in Dashboard.tsx.
 *
 * Capability follows DATA, absence is clean: no venue = no Hall
 * place; venue with zero tables = Hall look-only (map, no seating
 * sections); confirmation-only shape = no Door place anywhere.
 * Helpers (HostAccessPanel) relocate Door <-> Overview so an
 * absent Door never strands team access.
 */
import type { GuestView } from "@/lib/types";

export type DashboardPlaceId = "overview" | "guests" | "hall" | "door" | "share";

export interface PlaceCaps {
  /** Venue set (hall view exists). */
  hasHall: boolean;
  /** Venue + tables (seat picking exists). */
  hasSeating: boolean;
  /** A door is run (not the confirmation-only shape). */
  hasDoor: boolean;
}

export interface DashboardPlaceDef {
  id: DashboardPlaceId;
  /** Canonical hash anchor: #place-<id>. */
  anchor: string;
  labelKey: "menuOverview" | "menuGuests" | "menuHall" | "menuDoor" | "menuShare";
  /** One plain line: what this place does (component-local copy). */
  purposeEn: string;
  purposeAr: string;
  /** Waheed: the one distinct element of this place, named. */
  distinctEn: string;
}

export const DASHBOARD_PLACES: readonly DashboardPlaceDef[] = [
  {
    id: "overview", anchor: "place-overview", labelKey: "menuOverview",
    purposeEn: "The night at a glance — who needs you and the numbers.",
    purposeAr: "الليلة في لمحة — من يحتاجك والأعداد.",
    distinctEn: "who needs you, then the numbers",
  },
  {
    id: "guests", anchor: "place-guests", labelKey: "menuGuests",
    purposeEn: "Replies, approvals and reminders — chase who has not answered yet.",
    purposeAr: "الردود والموافقات والتذكيرات — تابع من لم يرد بعد.",
    distinctEn: "who has not answered yet",
  },
  {
    id: "hall", anchor: "place-hall", labelKey: "menuHall",
    purposeEn: "The hall and who sits where.",
    purposeAr: "القاعة ومن يجلس أين.",
    distinctEn: "the hall map",
  },
  {
    id: "door", anchor: "place-door", labelKey: "menuDoor",
    purposeEn: "The door team, ready for the night.",
    purposeAr: "فريق الباب، جاهز لليلة المناسبة.",
    distinctEn: "open the door lane",
  },
  {
    id: "share", anchor: "place-share", labelKey: "menuShare",
    purposeEn: "The invitation link you send, printing, and designs.",
    purposeAr: "رابط الدعوة الذي ترسله، والطباعة، والتصاميم.",
    distinctEn: "the invitation link you send",
  },
];

export function placeVisible(id: DashboardPlaceId, caps: PlaceCaps): boolean {
  if (id === "hall") return caps.hasHall;
  if (id === "door") return caps.hasDoor;
  return true;
}

export function visiblePlaces(caps: PlaceCaps): DashboardPlaceDef[] {
  return DASHBOARD_PLACES.filter((p) => placeVisible(p.id, caps));
}

/**
 * Section component names per place, in render order. Exactly-once
 * across visible places is tested per combination. Seating
 * sections exist only with seating; HostAccessPanel sits with the
 * door team when a door runs, else in Overview.
 */
export function sectionsForPlace(id: DashboardPlaceId, caps: PlaceCaps): string[] {
  switch (id) {
    case "overview":
      return [
        "ExceptionInbox", "StatsSection", "MealCounts", "CateringFreeze",
        ...(caps.hasDoor ? [] : ["HostAccessPanel"]),
        "AccountPanel",
      ];
    case "guests":
      return ["ApprovalQueue", "SendQueue", "NightReport", "AccessRequests"];
    case "hall":
      return caps.hasSeating
        ? ["HallMapSection", "VipAssign", "SuggestionsSection", "SeatingRulesPanel", "BulkSeating", "SwapSection"]
        : ["HallMapSection"];
    case "door":
      return ["DoorSetupChecklist", "HostAccessPanel"];
    case "share":
      return ["LinksPanel", "PrintSection", "TemplatesSection"];
  }
}

/**
 * Section + legacy group anchors -> the place that must show for
 * the anchor to be reachable. Canonical place anchors resolve to
 * themselves. Old links (home, hub, readiness, settings, guest
 * manager) keep working; new links use #place-<id>.
 */
const ANCHOR_PLACE: Record<string, DashboardPlaceId> = {
  "dashboard-tonight": "overview",
  "dashboard-guests": "guests",
  "dashboard-seating": "hall",
  "dashboard-share": "share",
  "dashboard-access": "door",
  "exception-inbox": "overview",
  meals: "overview",
  "seat-requests": "guests",
  "non-responders": "guests",
  "night-report": "guests",
  "access-requests": "guests",
  vip: "hall",
  swap: "hall",
  links: "share",
  "print-plan": "share",
  "print-cards": "share",
  "print-pack": "share",
};

export function placeForHash(hash: string): DashboardPlaceId | null {
  const id = hash.replace(/^#/, "");
  if (!id) return null;
  const place = DASHBOARD_PLACES.find((p) => p.anchor === id);
  if (place) return place.id;
  return ANCHOR_PLACE[id] ?? null;
}

export interface PlaceNeedInput {
  guests: (Pick<GuestView, "status" | "source" | "approved" | "accessRequest" | "mode" | "seats"> & { isSample?: boolean })[];
  seatRequests: number;
  hasSeating: boolean;
}

export type PlaceNeedCounts = Record<DashboardPlaceId, number>;

/**
 * Badge counts — people/requests waiting on the host, each guest
 * counted once, samples never (same signals as before S8):
 * Guests = unreplied / waiting-approval / access-request guests
 * plus seat requests; Hall = VIP guests without a seat. Overview,
 * Door and Share have no waiting signal — no invented badge
 * (door arrivals are shown as honest counts inside Door).
 */
export function placeNeedCounts(input: PlaceNeedInput): PlaceNeedCounts {
  const guestsNeedingHost = input.guests.filter(
    (g) =>
      !g.isSample &&
      (g.status === "INVITED" ||
        (g.source === "general" && !g.approved) ||
        Boolean(g.accessRequest)),
  ).length;
  const vipUnseated = input.hasSeating
    ? input.guests.filter((g) => !g.isSample && g.mode === "assigned" && g.seats.length === 0).length
    : 0;
  return {
    overview: 0,
    guests: guestsNeedingHost + (input.hasSeating ? input.seatRequests : 0),
    hall: vipUnseated,
    door: 0,
    share: 0,
  };
}
