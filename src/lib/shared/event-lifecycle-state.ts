/**
 * Event lifecycle state — shared leaf (ceremony2 slice G audit fix).
 *
 * The month-later question every guest surface must answer the same
 * way: "the day has passed — what does this link show now?" Before
 * this leaf, only the wedding film had a post-event phase
 * (thank-you); a birthday/conference guest reopening the link a
 * month later got the live invitation and a live reply form for a
 * finished night, and each surface would have had to invent its own
 * past-date logic to fix that.
 *
 * Policy is NOT re-decided here: view/reply/door close instants come
 * from self-serve-journey (the one link-lifetime source the server
 * gate also enforces). This leaf only names the phase a surface is
 * in, so copy and gating can never drift between the general link,
 * private links and occasion ceremonies:
 *
 *  - "upcoming"          before the event instant
 *  - "today"             event instant .. replies close (day after):
 *                        the night itself + the morning after; door
 *                        and replies still open
 *  - "thank-you"         replies closed, view still open, inside the
 *                        first month after the day — show gratitude /
 *                        look-back, never a reply form
 *  - "keepsake"          replies closed, view open for good
 *                        (wedding/engagement/katb-kitab/henna)
 *  - "look-back"         replies closed, view open until its dated
 *                        close (family ~1 year), past thank-you month
 *  - "host-controlled"   replies closed, no automatic view close —
 *                        host decides; surface shows look-back, and
 *                        closing the general link stays their verb
 *  - "closed"            view close passed (company/conference
 *                        +30d, family +365d): calm closed state
 *  - "cancelled"         host cancelled: calm cancelled state wins
 *                        over every date phase
 *
 * A bad stored date fails toward the live night ("upcoming",
 * everything open) — same direction as the server gate: never lock
 * a guest out on data we cannot read.
 *
 * Guest-safe: no price, lock or registration vocabulary. Wiring
 * (GeneralLinkForm / InviteScreen / OccasionCeremony) is the
 * coordinator's merge step — those files are owned by slices
 * A/B/E this round; this leaf is additive and collision-free.
 */
import {
  doorClosesAt,
  linkClosesAt,
  linkLifetimeFor,
  repliesCloseAt,
} from "./self-serve-journey";

export type EventLifecyclePhase =
  | "upcoming"
  | "today"
  | "thank-you"
  | "keepsake"
  | "look-back"
  | "host-controlled"
  | "closed"
  | "cancelled";

export interface EventLifecycleState {
  phase: EventLifecyclePhase;
  /** Guest may still reply / change a seat. */
  repliesOpen: boolean;
  /** Guest may still view the invitation. */
  viewOpen: boolean;
  /** Door check-in still belongs to this night. */
  doorOpen: boolean;
  /** When replies close (null = unreadable date, fail open). */
  repliesCloseAt: Date | null;
  /** When the guest view closes (null = keepsake/host-controlled). */
  viewClosesAt: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** The thank-you window: the first month after the day. */
export const THANK_YOU_WINDOW_DAYS = 30;

export function eventLifecycleState(input: {
  /** Event date ISO string as stored. */
  date: string;
  eventType: string | null | undefined;
  cancelled?: boolean;
  now?: Date;
}): EventLifecycleState {
  const repliesClose = repliesCloseAt(input.date, input.eventType);
  const viewClose = linkClosesAt(input.date, input.eventType);
  const doorClose = doorClosesAt(input.date);
  const eventAt = new Date(input.date);
  const now = input.now ?? new Date();

  if (input.cancelled) {
    return {
      phase: "cancelled",
      repliesOpen: false,
      viewOpen: false,
      doorOpen: false,
      repliesCloseAt: repliesClose,
      viewClosesAt: viewClose,
    };
  }
  if (Number.isNaN(eventAt.getTime()) || !repliesClose || !doorClose) {
    return {
      phase: "upcoming",
      repliesOpen: true,
      viewOpen: true,
      doorOpen: true,
      repliesCloseAt: null,
      viewClosesAt: null,
    };
  }

  const repliesOpen = now.getTime() < repliesClose.getTime();
  const doorOpen = now.getTime() < doorClose.getTime();
  const viewOpen = !viewClose || now.getTime() < viewClose.getTime();

  let phase: EventLifecyclePhase;
  if (!viewOpen) phase = "closed";
  else if (now.getTime() < eventAt.getTime()) phase = "upcoming";
  else if (repliesOpen) phase = "today";
  else if (
    now.getTime() <
    eventAt.getTime() + THANK_YOU_WINDOW_DAYS * DAY_MS
  )
    phase = "thank-you";
  else if (linkLifetimeFor(input.eventType) === "keepsake")
    phase = "keepsake";
  else if (linkLifetimeFor(input.eventType) === "host-controlled")
    phase = "host-controlled";
  else phase = "look-back";

  return {
    phase,
    repliesOpen,
    viewOpen,
    doorOpen,
    repliesCloseAt: repliesClose,
    viewClosesAt: viewClose,
  };
}
