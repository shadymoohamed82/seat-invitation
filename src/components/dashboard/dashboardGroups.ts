/**
 * Dashboard division — the pure leaf (Details Wave 2 slice 3).
 *
 * The dashboard was one flat scroll of 17 sections / 20 headings
 * (Wave 0 count). It is now five host-journey groups, in the order
 * a host works through an event:
 *
 *   Tonight · Guests & replies · Seating · Share & print ·
 *   Access & setup
 *
 * This file owns ONLY the division facts, so they are unit-testable
 * without a DOM (the repo has no DOM test setup): which section
 * lives in which group (every existing section exactly once), the
 * need count behind each group's badge, which groups start open,
 * and which group a section anchor belongs to. Rendering and the
 * open/closed state live in DashboardGroup.tsx; composition stays
 * in Dashboard.tsx.
 *
 * NOTHING URGENT HIDES: Tonight is always open. Any other group
 * with a need starts open, and a need arriving by poll (0 → >0)
 * auto-opens its group. A host who deliberately collapses a needy
 * group is respected — the badge stays on the heading — until a
 * new need arrives after the group went calm, or they follow a
 * NeedsYou link into it (groupForHash).
 *
 * Anchors are stable for the coming host menu: each group carries
 * `dashboard-<id>`; the section anchors that already exist
 * (#non-responders, #vip, …) keep working and open their group.
 */
import type { GuestView } from "@/lib/types";

export type DashboardGroupId = "tonight" | "guests" | "seating" | "share" | "access";

export interface DashboardGroupDef {
  id: DashboardGroupId;
  /** Stable anchor id on the group wrapper — the menu links here. */
  anchor: string;
  /** Dictionary key for the gold heading. */
  titleKey:
    | "dashGroupTonight"
    | "dashGroupGuests"
    | "dashGroupSeating"
    | "dashGroupShare"
    | "dashGroupAccess";
  /** Tonight never collapses. */
  alwaysOpen: boolean;
  /** One plain line: what this section does (UX-C). Component-local
   *  bilingual copy — dict caps; EN/AR purity pinned in tests. */
  purposeEn: string;
  purposeAr: string;
  /** Section component names, in render order. Exactly-once is tested. */
  sections: readonly string[];
}

export const DASHBOARD_GROUPS: readonly DashboardGroupDef[] = [
  {
    id: "tonight",
    anchor: "dashboard-tonight",
    titleKey: "dashGroupTonight",
    alwaysOpen: true,
    purposeEn: "The night at a glance — who needs you, the numbers, the hall.",
    purposeAr: "الليلة في لمحة — من يحتاجك، والأعداد، والقاعة.",
    sections: ["ExceptionInbox", "StatsSection", "HallMapSection", "MealCounts", "CateringFreeze"],
  },
  {
    id: "guests",
    anchor: "dashboard-guests",
    titleKey: "dashGroupGuests",
    alwaysOpen: false,
    purposeEn: "Replies, approvals and reminders — chase who has not answered yet.",
    purposeAr: "الردود والموافقات والتذكيرات — تابع من لم يرد بعد.",
    sections: ["ApprovalQueue", "SendQueue", "NightReport", "AccessRequests"],
  },
  {
    id: "seating",
    anchor: "dashboard-seating",
    titleKey: "dashGroupSeating",
    alwaysOpen: false,
    purposeEn: "Who sits where — assign seats, take suggestions, swap guests.",
    purposeAr: "من يجلس أين — عيّن المقاعد وخذ الاقتراحات وبادل الضيوف.",
    sections: ["VipAssign", "SuggestionsSection", "SeatingRulesPanel", "BulkSeating", "SwapSection"],
  },
  {
    id: "share",
    anchor: "dashboard-share",
    titleKey: "dashGroupShare",
    alwaysOpen: false,
    purposeEn: "The invitation link you send, and printing for the night.",
    purposeAr: "رابط الدعوة الذي ترسله، والطباعة لليلة المناسبة.",
    sections: ["LinksPanel", "PrintSection", "TemplatesSection"],
  },
  {
    id: "access",
    anchor: "dashboard-access",
    titleKey: "dashGroupAccess",
    alwaysOpen: false,
    purposeEn: "Who can help you run this event, and the door-team setup.",
    purposeAr: "من يساعدك في إدارة المناسبة، وتجهيز فريق الباب.",
    sections: ["HostAccessPanel", "AccountPanel", "DoorSetupChecklist"],
  },
];

/**
 * Section anchors that already exist inside the groups (NeedsYou
 * links, print targets) → the group that must open for the anchor
 * to be reachable. Group anchors resolve to themselves.
 */
const ANCHOR_GROUP: Record<string, DashboardGroupId> = {
  meals: "tonight",
  "seat-requests": "guests",
  "non-responders": "guests",
  "night-report": "guests",
  "access-requests": "guests",
  links: "share",
  vip: "seating",
  swap: "seating",
  "print-plan": "share",
  "print-cards": "share",
};

/** The group a `#hash` lands in, or null when it is not a dashboard anchor. */
export function groupForHash(hash: string): DashboardGroupId | null {
  const id = hash.replace(/^#/, "");
  if (!id) return null;
  const group = DASHBOARD_GROUPS.find((g) => g.anchor === id);
  if (group) return group.id;
  return ANCHOR_GROUP[id] ?? null;
}

export interface GroupNeedInput {
  guests: (Pick<GuestView, "status" | "source" | "approved" | "accessRequest" | "mode" | "seats"> & { isSample?: boolean })[];
  /** Seat-pick requests waiting in the approval queue. */
  seatRequests: number;
  hasSeating: boolean;
}

export type GroupNeedCounts = Record<DashboardGroupId, number>;

/**
 * The badge count per group — people/requests waiting on the host,
 * from the same signals NeedsYou lists, each guest counted once:
 *
 * - Guests & replies: real guests who haven't replied (INVITED —
 *   chaseable or waiting approval, the send queue's two lists),
 *   plus guests with an access request, plus seat requests waiting
 *   in the queue. A guest in two of those is still one person.
 *   Sample guests never badge: they need no host verb (2026-12-14).
 * - Seating: VIP (assigned-mode) guests without a seat.
 * - Tonight / Share & print / Access & setup have no waiting-on-host
 *   signal of their own, so they never carry a badge — inventing
 *   one would be a number that does not add up.
 */
export function groupNeedCounts(input: GroupNeedInput): GroupNeedCounts {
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
    tonight: 0,
    guests: guestsNeedingHost + (input.hasSeating ? input.seatRequests : 0),
    seating: vipUnseated,
    share: 0,
    access: 0,
  };
}

export type GroupOpenState = Record<DashboardGroupId, boolean>;

/** Tonight open; needy groups open; calm groups collapsed. */
export function initialOpenGroups(
  needs: GroupNeedCounts,
  opts?: { shareFirst?: boolean },
): GroupOpenState {
  return {
    tonight: true,
    guests: needs.guests > 0,
    seating: needs.seating > 0,
    // Wedding/confirmation dashboard: sharing the one link is the
    // couple's first job, so Share starts open (no badge invented).
    share: needs.share > 0 || Boolean(opts?.shareFirst),
    access: needs.access > 0,
  };
}

/**
 * Poll update: a need arriving in a calm group (0 → >0) auto-opens
 * it. A need that merely grows or shrinks does not reopen a group
 * the host collapsed on purpose — the badge carries the news.
 */
export function openGroupsOnNeedChange(
  prevNeeds: GroupNeedCounts,
  needs: GroupNeedCounts,
  open: GroupOpenState,
): GroupOpenState {
  const next = { ...open, tonight: true };
  for (const group of DASHBOARD_GROUPS) {
    if (prevNeeds[group.id] === 0 && needs[group.id] > 0) next[group.id] = true;
  }
  return next;
}
