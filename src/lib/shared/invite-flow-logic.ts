/**
 * Guest journey — pure decision logic for the invite flow.
 *
 * This file is framework-free on purpose: every branch here used to
 * live inline in InviteFlow.tsx, and moving it out unchanged is only
 * safe if the branches can be tested without rendering anything.
 * `useInviteFlow` (src/components/invite/useInviteFlow.ts) owns the
 * React state and calls
 * these helpers; `tests/invite-flow-split.test.ts` pins each branch.
 * No behaviour lives here that the hook does not call, and no branch
 * here fetches, sets state, or touches the DOM.
 *
 * Client-safe pure leaf in src/lib/shared (feature boundaries row 4,
 * D-4-2): the hook imports it directly; never behind the guests
 * server barrel.
 */
import type { Event, Guest, SeatView, TableWithSeats, Venue } from "@/lib/types";
import type { EffectiveOrganizerIdentity } from "@/lib/shared/organizer-identity-resolution";

/** The guest journey, in order (see useInviteFlow for the map). */
export type InviteStep =
  | "invite"
  | "map"
  | "confirm"
  | "card"
  | "declined"
  | "waiting"
  | "change-map"
  | "change-confirm"
  | "change-meal";

/** One of this guest's own seat requests — pending + latest decided,
 *  never another guest's (v2.8 Wave 2). */
export interface HoldRequestView {
  id: string;
  status: "pending" | "approved" | "denied";
  tableLabel: string;
  seatLabel: string;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface InviteData {
  guest: Guest;
  event: Event;
  /**
   * Phase 3 (M3): null/undefined for a no-hall event — the server
   * payload (InvitePayload) already carries `Venue | undefined`, and
   * the client must not pretend otherwise: InviteScreen, EntryCard
   * and the waiting screen all render for seatless guests and hide
   * the venue line + photo when there is none. The map step is the
   * only place a venue is required (InviteFlow narrows on it).
   */
  venue: Venue | null | undefined;
  tables: TableWithSeats[];
  seats: SeatView[];
  holdRequests?: HoldRequestView[];
  /**
   * O5: the event's EFFECTIVE organizer identity, guest-safe (the
   * server payload's `organizer`). Null = no host line. Optional
   * so older payload shapes still typecheck (the fingerprint
   * precedent) — a payload without it renders exactly as before.
   */
  organizer?: EffectiveOrganizerIdentity | null;
  /**
   * S-22: the poller fingerprint for this payload (same triple as
   * GET /api/invite/[token]/version). The hook syncs its poller refs
   * from it so the next tick does not re-fetch what an action just
   * delivered. Optional so older payload shapes still typecheck.
   */
  fingerprint?: { version: string; guestStatus: string; requestsVersion: string };
}

export interface PendingRequest {
  requestId: string;
  tableLabel: string;
  seatLabel: string;
}

export interface DeclinedRequest {
  tableLabel: string;
  seatLabel: string;
  reason: string | null;
}

/**
 * Reconcile this guest's own seat requests against the request the
 * guest was already waiting on (if any). Mirrors the loadData
 * reconciliation in useInviteFlow, branch for branch:
 * - a pending request (re)builds the waiting state — including after
 *   a reload, when the client-side state is gone — and clears any
 *   earlier decline copy;
 * - a request we were waiting on that is now decided-denied becomes
 *   the decline copy on the map (the guest sees the reason once, on
 *   the map, and picks another seat);
 * - an approved request shows up as a real hold (the approval effect
 *   in the hook moves the guest on); nothing to reconcile here;
 * - with no pending request and nothing waited on, nothing changes.
 */
export function reconcileHoldRequests(
  own: HoldRequestView[],
  pendingRequestId: string | null,
):
  | { kind: "pending"; pending: PendingRequest }
  | { kind: "decided"; declined: DeclinedRequest | null; goToMap: boolean }
  | { kind: "none" } {
  const pending = own.find((r) => r.status === "pending");
  if (pending) {
    return {
      kind: "pending",
      pending: {
        requestId: pending.id,
        tableLabel: pending.tableLabel,
        seatLabel: pending.seatLabel,
      },
    };
  }
  if (pendingRequestId) {
    const decided = own.find((r) => r.id === pendingRequestId);
    if (decided && decided.status === "denied") {
      return {
        kind: "decided",
        declined: {
          tableLabel: decided.tableLabel,
          seatLabel: decided.seatLabel,
          reason: decided.reason,
        },
        goToMap: true,
      };
    }
    return { kind: "decided", declined: null, goToMap: false };
  }
  return { kind: "none" };
}

/**
 * Which step a fresh payload puts the guest on. Mirrors the step
 * chain at the end of loadData, in the same order — status first,
 * then approval, then a pending request, then leaving the waiting
 * room. Returns null when the payload leaves the current step alone.
 */
export function deriveStepFromPayload(
  guest: Pick<Guest, "status" | "source" | "approved">,
  currentStep: InviteStep,
  hasPendingRequest: boolean,
): InviteStep | null {
  if (guest.status === "DECLINED") return "declined";
  if (guest.status === "CONFIRMED" || guest.status === "ARRIVED") return "card";
  if (guest.source === "general" && !guest.approved) return "waiting";
  if (hasPendingRequest) return "map";
  // Approved since the last check: leave the waiting room.
  if (currentStep === "waiting") return "invite";
  return null;
}

/** This guest's held and already-booked seats (a VIP's reserved seats
 *  count — holdSeat counts them server-side too). */
export function seatsOfGuest(
  seats: SeatView[],
  guestId: string,
): { held: SeatView[]; booked: SeatView[] } {
  return {
    held: seats.filter((s) => s.status === "HELD" && s.heldByGuestId === guestId),
    booked: seats.filter((s) => s.status === "BOOKED" && s.bookedByGuestId === guestId),
  };
}

/** Held + booked seats for one guest — the coverage count the flow
 *  compares against the party size before opening confirm. */
export function countCoveredSeats(seats: SeatView[], guestId: string): number {
  const { held, booked } = seatsOfGuest(seats, guestId);
  return held.length + booked.length;
}

/**
 * The party-coming value sent with confirm (v2.5, A2): an explicit
 * choice wins; otherwise fewer coming than invited declares the held
 * count in the same transaction, and a full party sends nothing.
 * When the guest never touches the selector, the held count is the
 * declaration (they held exactly the seats they need).
 */
export function effectivePartyComing(
  partyComing: number | null,
  heldCount: number,
  partySize: number,
): number | undefined {
  return partyComing ?? (heldCount < partySize ? heldCount : undefined);
}
