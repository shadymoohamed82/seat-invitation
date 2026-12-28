/**
 * Pure dashboard derivations (Wave 3 split of Dashboard.tsx).
 *
 * These are the exact filters/counts the dashboard composer used to
 * compute inline with useMemo / inline .filter() calls. They live
 * here so they are unit-testable without rendering React (the repo
 * has no DOM test setup — see tests/seating-rules-ui.test.ts header)
 * and so the composer + the useDashboard hook share one definition.
 * No behaviour change: same predicates, same order, same results.
 */
import type { GuestView, SeatView } from "@/lib/types";
import { isChaseable } from "@/lib/shared/host-needs";

export interface DashboardGuestLists {
  /** Chaseable non-responders (host-needs isChaseable: INVITED +
   *  approved + real) — the same guests the send queue shows.
   *  Sample/unapproved INVITED guests are not chased. */
  nonResponders: GuestView[];
  /** Guests who may still be seated (not DECLINED, no seats yet). */
  unseatedGuests: GuestView[];
  /** Guests with at least one seat. */
  seatedGuests: GuestView[];
  /** VIP (assigned-mode) guests with no seat yet. */
  vipUnseated: number;
  /** Guests with an access request (entrance / step-free). */
  accessRequestCount: number;
  /** Guests waiting for host approval on the general link. */
  waitingApprovalCount: number;
}

export function deriveGuestLists(guests: GuestView[]): DashboardGuestLists {
  return {
    nonResponders: guests.filter(isChaseable),
    unseatedGuests: guests.filter(
      (g) => g.status !== "DECLINED" && g.seats.length === 0,
    ),
    seatedGuests: guests.filter((g) => g.seats.length > 0),
    vipUnseated: guests.filter(
      // Sibling of placeNeedCounts: DECLINED VIP is unactionable.
      (g) => g.status !== "DECLINED" && g.mode === "assigned" && g.seats.length === 0,
    ).length,
    accessRequestCount: guests.filter((g) => g.accessRequest).length,
    // S-3 (NIT-5): no code path ever writes status PENDING_APPROVAL —
    // an approval-mode general-link registration writes INVITED +
    // approved = 0, so "waiting for approval" is source ===
    // "general" && !approved. A decline waits for nobody, so
    // DECLINED never counts (legacy approved=0 declines included).
    waitingApprovalCount: guests.filter(
      (g) => g.source === "general" && !g.approved && g.status !== "DECLINED",
    ).length,
  };
}

/**
 * A host URL with the secret appended when the host has one — the
 * settings / duplicate links. Without a secret the bare path is
 * returned, exactly as Dashboard.tsx built it inline before.
 */
export function hostHref(path: string, hostSecret: string | null): string {
  return hostSecret
    ? `${path}?host=${encodeURIComponent(hostSecret)}`
    : path;
}

/**
 * "T-01 · 2" for the currently selected seat, "" when nothing is
 * selected or the id matches no seat — the label the hall-map hint
 * and the VIP panel show. (Was an inline IIFE in Dashboard.tsx.)
 */
export function selectedSeatLabel(
  seats: SeatView[],
  selectedSeatId: string | null,
): string {
  if (!selectedSeatId) return "";
  const seat = seats.find((s) => s.id === selectedSeatId);
  return seat ? `${seat.tableLabel} · ${seat.label}` : "";
}
