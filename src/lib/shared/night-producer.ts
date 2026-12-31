/**
 * Night producer (Wave 4 Slice 5) — pure rules, client-safe.
 *
 * The assistant as the night's producer: it watches the event's
 * real state deterministically, speaks ONLY when there is a verb
 * worth doing, prepares the work as a card, and never acts
 * without the host's tap. Zero Gemini calls — every card is a
 * scoped count the dashboard already knows, rendered by code.
 * Silence is a valid output: no card worth a verb = no card.
 *
 * The cards live INSIDE the one exception inbox (Slice 3) — this
 * module decides which verbs lead; the inbox below keeps the
 * per-guest actions. One inbox, never a fork. Walk-in/waitlist
 * states are Slice 4's, read here, never re-decided.
 */
import type { EventPhase } from "./host-calm";
import { arrivalsInWindow } from "./door-rush";
import { isWaitingApproval } from "./host-needs";

export type ProducerCardKind =
  | "walkin" | "unapproved" | "door-rush" | "seat-request"
  | "catering-diff" | "waitlist" | "chase" | "vip-outside";

export interface ProducerGuest {
  status: string;
  /** Absent = approved/real (older callers); chase uses host-needs truth. */
  approved?: boolean;
  isSample?: boolean;
  isVip?: boolean;
  isWalkin?: boolean;
  waitlistAt?: string | null;
  checkedInAt?: string | null;
  partySize: number;
}

export interface ProducerInput {
  phase: EventPhase;
  /** Calendar days to the event (shared days-to-go helper). */
  daysToGo: number | null;
  /** Minutes since the event start; null before it. */
  minutesSinceStart: number | null;
  guests: ProducerGuest[];
  seatRequests: number;
  /** Slice 3 catering freeze diff: changed meal rows + covers delta. */
  cateringDiffRows: number;
  cateringCoversDelta: number;
  now: Date;
}

export interface ProducerCard {
  kind: ProducerCardKind;
  /** The headline count (people/rows the verb acts on). */
  count: number;
  /** A second honest number where the verb needs it (rush: still outside). */
  secondary: number | null;
  /** Where the host tap lands — the inbox row or the owning section. */
  href: string;
}

/** Chasing is worth it inside two weeks; earlier is nagging. */
export const PRODUCER_CHASE_DAYS = 14;
/** A rush is a rush: this many arrivals inside 10 minutes. */
export const PRODUCER_RUSH_ARRIVALS = 8;
/** VIPs get 45 minutes of grace before the producer whispers. */
export const PRODUCER_VIP_GRACE_MIN = 45;
/** Never more than three verbs at once — calm is the product. */
export const PRODUCER_MAX_CARDS = 3;

const PRIORITY: Record<ProducerCardKind, number> = {
  walkin: 1,          // a person standing at the door
  unapproved: 2,      // a person waiting for a yes
  "door-rush": 3,     // the night is moving fast
  "seat-request": 4,
  "catering-diff": 5, // the kitchen number moved
  waitlist: 6,
  chase: 7,
  "vip-outside": 8,
};

const HREF: Record<ProducerCardKind, string> = {
  walkin: "#exception-inbox",
  unapproved: "#exception-inbox",
  "door-rush": "#exception-inbox",
  "seat-request": "#seat-requests",
  "catering-diff": "#catering-freeze",
  waitlist: "#exception-inbox",
  chase: "#non-responders",
  "vip-outside": "#non-responders",
};

/**
 * The producer's cards for this moment, in decision order, at
 * most three. After the night the producer is silent — the
 * wrap-up is the report's job (HN3), not a stale nag list.
 * Snoozed kinds (host tapped ×, remembered for a day by the
 * client) never re-nag.
 */
export function buildProducerCards(
  input: ProducerInput,
  snoozed: ReadonlySet<ProducerCardKind> = new Set(),
): ProducerCard[] {
  if (input.phase === "after") return [];
  const g = input.guests;
  // People, not parties — same unit as Home Needs-you/eventStats.
  const count = (pred: (x: ProducerGuest) => boolean) =>
    g.filter(pred).reduce((n, x) => n + (x.partySize || 1), 0);
  const cards: ProducerCard[] = [];
  const push = (kind: ProducerCardKind, n: number, secondary: number | null = null) => {
    if (n > 0 && !snoozed.has(kind)) {
      cards.push({ kind, count: n, secondary, href: HREF[kind] });
    }
  };

  push("walkin", count((x) => Boolean(x.isWalkin) && x.status === "PENDING_APPROVAL"));
  push("unapproved", count((x) => !x.isWalkin && (x.status === "PENDING_APPROVAL" || isWaitingApproval(x))));
  if (input.phase === "during") {
    const arrivals = arrivalsInWindow(g.map((x) => x.checkedInAt ?? null), input.now, 10);
    const outside = count((x) => x.status === "CONFIRMED");
    if (arrivals >= PRODUCER_RUSH_ARRIVALS && outside > 0) {
      push("door-rush", arrivals, outside);
    }
  }
  push("seat-request", input.seatRequests);
  if (input.cateringDiffRows > 0 || input.cateringCoversDelta !== 0) {
    push("catering-diff", Math.max(input.cateringDiffRows, 1), input.cateringCoversDelta);
  }
  push("waitlist", count((x) =>
    Boolean(x.waitlistAt) && !["CONFIRMED", "ARRIVED", "DECLINED"].includes(x.status)));
  if (
    input.phase === "before" &&
    input.daysToGo !== null &&
    input.daysToGo >= 0 &&
    input.daysToGo <= PRODUCER_CHASE_DAYS
  ) {
    push("chase", count((x) => x.status === "INVITED" && x.approved !== false && !x.isSample));
  }
  if (
    input.phase === "during" &&
    input.minutesSinceStart !== null &&
    input.minutesSinceStart >= PRODUCER_VIP_GRACE_MIN
  ) {
    push("vip-outside", count((x) => Boolean(x.isVip) && x.status === "CONFIRMED"));
  }
  return cards
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind])
    .slice(0, PRODUCER_MAX_CARDS);
}
