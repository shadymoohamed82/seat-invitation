/**
 * Event readiness — the pure leaf (UX-C, sections connected).
 *
 * The dashboard sections each worked; nothing connected them into
 * the one journey a host actually walks:
 *
 *   add guests → share the invitation → replies come in →
 *   (seat guests) → (prepare the door)
 *
 * A fresh event read "All calm — nothing needs you" in the inbox
 * while nothing had been shared at all. This leaf derives the
 * journey from signals the dashboard payload already holds — no
 * new fetch, no invented progress:
 *
 * - Persona-true: a step exists only for a capability the host
 *   opted into. A confirmation-only wedding sees share + replies
 *   and is never nagged about guests-by-name, hall, seating or
 *   door. Seating appears only with seating; the door step only
 *   when the event is not the simple-confirmation shape (the same
 *   gate DoorSetupChecklist uses).
 * - Honest done: share is done only when a real signal says the
 *   invitation went out (host sent a link, a link was opened, the
 *   general link was opened, or a reply already arrived). The
 *   door is never claimed done before a real check-in — creating
 *   the door-team link is not in this payload, so the step stays
 *   "prepare" until the night proves it.
 * - Sample guests never count (demo strip is hidden entirely —
 *   the demo banner already explains that surface).
 * - Hidden once the night starts: during/after, the inbox and
 *   numbers lead; preparation guidance would be clutter.
 *
 * Rendering lives in EventReadiness.tsx; this file is facts only.
 */
import { isChaseable } from "@/lib/shared/host-needs";

export type ReadinessStepId = "guests" | "share" | "replies" | "seating" | "door";
export type ReadinessStepState = "done" | "next" | "later";

export interface ReadinessStep {
  id: ReadinessStepId;
  state: ReadinessStepState;
  /**
   * Plain count for the step's own words, or null when a number
   * would not add up: guests added / still to reply / seating
   * decisions waiting.
   */
  count: number | null;
}

export interface ReadinessGuest {
  status: string;
  isSample: boolean;
  approved: boolean;
  source: string;
  inviteSentAt: string | null;
  linkOpenedAt: string | null;
  mode: string;
  seats: readonly unknown[];
  checkedInAt: string | null;
}

export interface ReadinessInput {
  linkMode: "private" | "general";
  generalLinkOpens: number;
  hasSeating: boolean;
  simpleConfirmation: boolean;
  phase: "before" | "during" | "after";
  isDemo: boolean;
  seatRequests: number;
  guests: readonly ReadinessGuest[];
}

export interface EventReadiness {
  steps: ReadinessStep[];
  /** The one next step, or null when every shown step is done. */
  nextId: ReadinessStepId | null;
  allDone: boolean;
}

export function eventReadiness(input: ReadinessInput): EventReadiness | null {
  if (input.isDemo || input.phase !== "before") return null;
  const real = input.guests.filter((g) => !g.isSample);
  const replied = real.filter((g) => g.status === "CONFIRMED" || g.status === "DECLINED");
  const awaiting = real.filter(isChaseable).length;
  const shared =
    input.generalLinkOpens > 0 ||
    replied.length > 0 ||
    real.some((g) => g.inviteSentAt || g.linkOpenedAt || g.source === "general");

  const raw: { id: ReadinessStepId; done: boolean; count: number | null }[] = [];
  // Named invitations need names first; the one-link shape does not.
  if (input.linkMode === "private") {
    raw.push({ id: "guests", done: real.length > 0, count: real.length });
  }
  raw.push({ id: "share", done: shared, count: null });
  raw.push({
    id: "replies",
    done: replied.length > 0 && awaiting === 0,
    count: awaiting,
  });
  if (input.hasSeating) {
    const decisions =
      real.filter((g) => g.mode === "assigned" && g.seats.length === 0).length +
      input.seatRequests;
    const seated = real.some((g) => g.seats.length > 0);
    raw.push({ id: "seating", done: decisions === 0 && seated, count: decisions });
  }
  if (!input.simpleConfirmation) {
    raw.push({
      id: "door",
      done: real.some((g) => g.checkedInAt),
      count: null,
    });
  }

  const nextIndex = raw.findIndex((s) => !s.done);
  const steps: ReadinessStep[] = raw.map((s, i) => ({
    id: s.id,
    count: s.count,
    state: s.done ? "done" : i === nextIndex ? "next" : "later",
  }));
  return {
    steps,
    nextId: nextIndex === -1 ? null : raw[nextIndex].id,
    allDone: nextIndex === -1,
  };
}
