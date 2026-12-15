/**
 * Guest lifecycle view — shared leaf (lifecycle slice L3+L2).
 *
 * Wires eventLifecycleState into the guest surfaces
 * (GeneralLinkForm / InviteScreen / OccasionCeremony) with the
 * flag-honesty rule that governs every word a guest reads:
 *
 *  - Phase DISPLAY is always safe. A finished day reads as a
 *    finished day — thank-you in the first month, then keepsake
 *    (wedding family), look-back (family year) or host-controlled
 *    — and no reply form / reply verb is offered once replies
 *    have closed (the day after the event, every persona). That
 *    is presentation, true in every LINK_LIFETIME_MODE.
 *  - Enforcement COPY is honest. Nothing here promises that a
 *    link has closed or will close on a date: while the flag is
 *    off/shadow — and for grandfathered and demo events in every
 *    mode — the server still serves the page, so a "closed"
 *    phase downgrades to look-back display here. The one closed
 *    screen a guest can reach renders only after the server
 *    itself refused with 410 LINK_CLOSED (enforce mode,
 *    non-grandfathered), which is the server stating a fact,
 *    never the client predicting one.
 *  - Demo is exempt, exactly as the server gate exempts it: the
 *    demo night must stay live whatever its stored date does.
 *  - A bad stored date fails toward the live night (the leaf's
 *    own direction): upcoming, replies open, no notice.
 *
 * Guest-safe throughout: no price, lock or registration words.
 */
import {
  eventLifecycleState,
  type EventLifecyclePhase,
} from "./event-lifecycle-state";

export type GuestLifecycleNotice = "thank-you" | "keepsake" | "look-back";

export interface GuestLifecycleView {
  /** Raw phase from the leaf (closed/cancelled included). */
  phase: EventLifecyclePhase;
  /** Post-event notice to show, or null while the night is live. */
  notice: GuestLifecycleNotice | null;
  /** Offer a reply form / reply verb / decline at all. */
  repliesOpen: boolean;
}

/** Dict keys for one notice — title + calm body, EN/AR pure. */
export function guestLifecycleCopyKeys(notice: GuestLifecycleNotice) {
  return {
    "thank-you": {
      title: "lifecycleThankYouTitle",
      body: "lifecycleThankYouBody",
    },
    keepsake: {
      title: "lifecycleKeepsakeTitle",
      body: "lifecycleKeepsakeBody",
    },
    "look-back": {
      title: "lifecycleLookBackTitle",
      body: "lifecycleLookBackBody",
    },
  }[notice] as {
    title:
      | "lifecycleThankYouTitle"
      | "lifecycleKeepsakeTitle"
      | "lifecycleLookBackTitle";
    body:
      | "lifecycleThankYouBody"
      | "lifecycleKeepsakeBody"
      | "lifecycleLookBackBody";
  };
}

export function guestLifecycleView(input: {
  date: string;
  eventType: string | null | undefined;
  /** Demo event: exempt from every close, as on the server. */
  exempt?: boolean;
  now?: Date;
}): GuestLifecycleView {
  if (input.exempt) {
    return { phase: "upcoming", notice: null, repliesOpen: true };
  }
  const state = eventLifecycleState({
    date: input.date,
    eventType: input.eventType,
    now: input.now,
  });
  switch (state.phase) {
    case "upcoming":
    case "today":
      return { phase: state.phase, notice: null, repliesOpen: true };
    case "thank-you":
      return { phase: state.phase, notice: "thank-you", repliesOpen: false };
    case "keepsake":
      return { phase: state.phase, notice: "keepsake", repliesOpen: false };
    case "look-back":
    case "host-controlled":
    // Closed on paper, but this page loaded — so the server has
    // not closed it (flag off/shadow, or grandfathered). Display
    // look-back, promise nothing. The enforced closed screen is
    // reached only through the server's own 410 LINK_CLOSED.
    case "closed":
      return { phase: state.phase, notice: "look-back", repliesOpen: false };
    case "cancelled":
      // No cancelled flag reaches guest data today (host delete
      // has its own screen); if one ever does, replies stop and
      // the look-back words stay calm and true.
      return { phase: state.phase, notice: "look-back", repliesOpen: false };
  }
}
