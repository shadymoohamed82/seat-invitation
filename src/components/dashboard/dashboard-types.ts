/**
 * Dashboard payload + hook state shapes — extracted verbatim from
 * useDashboard.ts (file-size ratchet, final-A): the hook file owns
 * behaviour, this sibling owns the two interfaces it returns.
 * useDashboard re-exports both types, so callers are unchanged.
 */
import type {
  Event,
  GuestView,
  SeatView,
  TableWithSeats,
  Venue,
  VenueTheme,
} from "@/lib/types";
import type { DashboardStats } from "./StatsSection";
import type { Suggestion } from "./SuggestionsSection";
import type { DashboardGuestLists } from "./dashboardDerived";

export interface DashboardData {
  event: Event;
  /**
   * Phase 3 (M2–M4 guard, §7.4): null/undefined for a no-hall event
   * — the GET route returns no venue row then. The theme fallback
   * (effectiveTheme, M1) already tolerates it; the hall map is gated
   * on it in Dashboard.tsx, and the header hides the venue line.
   */
  venue: Venue | null | undefined;
  tables: TableWithSeats[];
  seats: SeatView[];
  stats: DashboardStats | null;
  guests: GuestView[];
  /** True when this request carried a valid host secret. */
  host: boolean;
  /** Direction 3, stage 1 (D-AI7): "host" | "deputy" | null — the
   * dashboard hides the AI button unless this is "host". */
  callerRole?: "host" | "deputy" | null;
  /** True when the event has a host link at all (legacy events may not). */
  hasHostSecret: boolean;
  /** True when the first guest has booked — a custom hall's map is
   * locked then (v2.3, §3.3) and the edit entry point hides. */
  layoutLocked: boolean;
  /** v2.6 host-only extras — keep-apart rules, link-resend requests
   * and the deputy. Never in the public (non-host) response. */
  keepApart?: { id: string; guestAId: string; guestAName: string; guestBId: string; guestBName: string }[];
  resends?: { guestId: string; guestName: string; method: string; requestedAt: string }[];
  deputy?: { name: string } | null;
}

export interface DashboardState extends DashboardGuestLists {
  data: DashboardData | null;
  error: string | null;
  /** v2.4 (item 5): the host deleted this event — the event GET
   * answers 410 with the event name, and the page says so plainly. */
  deleted: { eventName: string } | null;
  /** The theme the host picked in Settings wins; otherwise the
   * venue's own theme. Null until the payload loads. */
  theme: VenueTheme | null;
  /** Phase 3 (M5): seating exists exactly when the event has a
   * venue AND tables — the composer gates every seating section
   * on this one value. False until the payload loads. */
  seating: boolean;
  /** Phase 3 (M5): the event has at least one meal option. */
  hasMeals: boolean;
  assignGuestId: string;
  selectedSeatId: string | null;
  /** The seat the host tapped on the map — selected, not assigned. */
  selectedSeat: SeatView | null;
  swapA: string;
  swapB: string;
  busy: boolean;
  reminded: Set<string>;
  suggestions: Suggestion[];
  /** v2.8 Wave 2: seat-pick requests waiting in the approval queue. */
  seatRequests: number;
  /** S-17: increments whenever the 3 s version tick sees the
   * fingerprint move — the approval queue refreshes off this signal
   * instead of its own 3 s interval, so the dashboard polls once per
   * tick, not twice (see ApprovalQueue refreshSignal). */
  approvalRefresh: number;
  /** Inline error notice (NN/g: what happened, why, what to do
   * next) — shown under the header, next to the action that failed.
   * No alert(). */
  notice: { title: string; reason?: string; action?: string } | null;
  /**
   * L-03: when the last successful dashboard load landed, and
   * whether the 3 s poll has failed since — the stats section
   * shows "Updated just now" after a good poll and a quiet
   * "Showing data from …" line when the poll is stale, instead of
   * an error banner. Null until the first load lands.
   */
  lastUpdatedAt: number | null;
  pollStale: boolean;
  /** When a settings save last succeeded — silent success read as
   * "did it save?"; the composer announces it, failures clear it. */
  savedAt: number | null;
  settingsHref: string;
  duplicateHref: string;
  /** Resolves true only when fresh data (or the deleted truth)
   * landed; false leaves the old data named stale, never live. */
  load: () => Promise<boolean>;
  dismissNotice: () => void;
  refreshSuggestions: () => Promise<void>;
  patchSettings: (patch: Partial<Event>) => Promise<void>;
  guestAction: (guestId: string, action: string) => Promise<void>;
  walkinAction: (guestId: string, action: "admit" | "decline") => Promise<void>;
  onSeatClick: (seat: SeatView) => void;
  confirmVipAssign: () => Promise<void>;
  assignOne: (guestId: string, seatId: string) => Promise<boolean>;
  pickAssignGuest: (guestId: string) => void;
  applySuggestion: (s: Suggestion) => Promise<void>;
  doSwap: () => Promise<void>;
  setSwapA: (id: string) => void;
  setSwapB: (id: string) => void;
  cancelSeatSelection: () => void;
  handleSeatRequests: (n: number) => void;
}
