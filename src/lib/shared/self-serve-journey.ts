/**
 * Self-serve journey + link lifetime — shared leaf (slice B).
 *
 * One source for the words every host surface uses to explain:
 * start free as a private draft → choose the occasion → edit it
 * yourself → open it to guests when ready → edit anytime after,
 * on the same link. Landing, signed-out home, the open/publish
 * funnel and Settings all read these keys, so the promise can
 * never drift between screens.
 *
 * Link lifetime is persona-true and splits VIEW from EDIT:
 *  - keepsake (wedding): the invitation stays viewable for
 *    guests to reopen; replies and changes close after the day.
 *  - closes-30 (company dinner, conference): the guest link
 *    closes 30 days after the event; the organizer's account
 *    keeps the event and its report.
 *  - host-controlled (everything else): no automatic close is
 *    promised; the host closes replies when they choose.
 *
 * COPY/SURFACE ONLY: no schema, no enforcement change. Nothing
 * here closes a link — it names the policy the surfaces state,
 * so a future enforcement slice implements exactly this leaf.
 * Host/visitor surfaces only: guests and the door never import
 * this (no price, lock or registration copy lives here at all).
 */

export type LinkLifetimeKind = "keepsake" | "closes-30" | "host-controlled";

/** Days after the event a company/conference guest link closes. */
export const LINK_CLOSE_DAYS = 30;

export function linkLifetimeFor(
  eventType: string | null | undefined,
): LinkLifetimeKind {
  if (eventType === "wedding") return "keepsake";
  if (eventType === "annual-dinner" || eventType === "conference") {
    return "closes-30";
  }
  return "host-controlled";
}

/** When the guest link closes, or null when it never auto-closes
 *  (keepsake view / host-controlled). Pure date math for copy
 *  and for the future enforcement slice to share. */
export function linkClosesAt(
  eventDateIso: string,
  eventType: string | null | undefined,
): Date | null {
  if (linkLifetimeFor(eventType) !== "closes-30") return null;
  const date = new Date(eventDateIso);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + LINK_CLOSE_DAYS * 24 * 60 * 60 * 1000);
}

/** Dict key naming the lifetime for one kind (view vs edit). */
export function linkLifetimeKey(kind: LinkLifetimeKind) {
  return {
    keepsake: "journeyLifetimeKeepsake",
    "closes-30": "journeyLifetimeCloses",
    "host-controlled": "journeyLifetimeHost",
  }[kind] as
    | "journeyLifetimeKeepsake"
    | "journeyLifetimeCloses"
    | "journeyLifetimeHost";
}

/** The five self-serve beats, in order, as dict key pairs. */
export const JOURNEY_STEPS = [
  { title: "journeyStepStart", what: "journeyStepStartWhat" },
  { title: "journeyStepChoose", what: "journeyStepChooseWhat" },
  { title: "journeyStepEdit", what: "journeyStepEditWhat" },
  { title: "journeyStepOpen", what: "journeyStepOpenWhat" },
  { title: "journeyStepAnytime", what: "journeyStepAnytimeWhat" },
] as const;

/** Organizer value: parties and halls, repeat nights, team. */
export const ORGANIZER_VALUE_KEYS = [
  "journeyOrganizerHalls",
  "journeyOrganizerRepeat",
  "journeyOrganizerTeam",
] as const;

/**
 * Market journey (2026-12-14): the publish step must be REACHABLE.
 * The open funnel existed with no link to it anywhere — a draft
 * host could only publish by typing the URL. One rule for every
 * entry (dashboard banner, home card, created panel): the entry
 * exists only while the funnel flag is on (off = the funnel page
 * 404s, so a link would be a dead end), only for a real draft
 * (published/demo/missing need no publish verb), and it carries
 * no price — pricing lives inside the funnel, owner-only.
 */
export function publishHrefFor(input: {
  funnelEnabled: boolean;
  eventId: string;
  isDraft: boolean;
}): string | null {
  if (!input.funnelEnabled || !input.isDraft || !input.eventId) return null;
  return `/events/${encodeURIComponent(input.eventId)}/open`;
}

/**
 * Register intent: where a visitor was headed survives the
 * sign-in wall (template pick, hall builder, team invite), so
 * registering lands them back on that exact step instead of a
 * generic home they must re-navigate from. Only same-site paths
 * are honoured — an absolute, protocol-relative, backslash or
 * API path is refused (open-redirect / token-smuggling guard),
 * as is anything implausibly long.
 */
export function safeNextPath(
  raw: string | null | undefined,
): string | null {
  if (!raw || raw.length > 512) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.includes("\\") || /[\u0000-\u001f\u007f]/.test(raw)) return null;
  if (raw === "/api" || raw.startsWith("/api/")) return null;
  return raw;
}

/** Sign-in wall href preserving intent; plain /home#signin without. */
export function signInHref(next: string | null | undefined): string {
  const safe = safeNextPath(next);
  return safe
    ? `/home?next=${encodeURIComponent(safe)}#signin`
    : "/home#signin";
}
