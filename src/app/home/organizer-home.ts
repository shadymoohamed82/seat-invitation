/**
 * Organizer Home data (Phase 4, O2 — Direction 1).
 *
 * The list a signed-in host sees on /home: their events, upcoming
 * first (soonest first), past below (most recent first), with honest
 * counts and a "Needs you" summary aggregated across the upcoming
 * events. The public home page (/) is untouched — this is a separate
 * route for signed-in hosts only.
 *
 * SCOPING — the only list source is listVisibleEvents (the
 * SQL-enforced scoped list): a signed-in account sees the demo +
 * its own events, never anyone else's, never an unowned secret-link
 * event. This module then drops the demo: the demo is the public
 * front door, not an owned event — it must never appear in
 * organizer history or counts (its settings re-seed; it has no
 * organizer). There is NO secret parameter anywhere in this module:
 * a host secret (?host=) opens its own event through its own route
 * and can never expand this list — a forwarded secret must not
 * become a way to enumerate other events.
 *
 * HONEST COUNTS — counts (confirmed, arrived) are loaded fresh from
 * eventStats on every call, on open, with no cache anywhere. If a
 * count cannot be loaded fresh (the stats read throws), that card
 * carries counts: null and the card shows date/status only — never
 * a stale number. A card showing "84 confirmed" from yesterday's
 * visit is a lie the host will act on.
 *
 * "Needs you" reuses the dashboard's NeedsYou pattern (each item is
 * a link to its section, never a dead count): approvals waiting and
 * non-responders come from eventStats per upcoming event, the
 * numbers deadline from the event row. Items are per event (the
 * event name is part of the label — an aggregate total across
 * events would not say WHERE to act) and link to that event's
 * dashboard section (#non-responders / #meals). Finished events
 * contribute nothing: nothing needs the host there.
 */
import { DEMO_EVENT_ID } from "@/features/events";
import { eventStats, listVisibleEvents, type PublicEvent } from "@/features/events";
import { formatEventDate, formatNeedsCount, venueName, type Lang } from "@/lib/i18n";
import { attachSourceEventNames, listTemplates, templateSummary, type TemplateSummary } from "@/features/templates";
import { listVenues } from "@/features/seating";
import { getClientLabels } from "@/features/organizer";
import type { HallFeature } from "@/lib/types";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";
import type { TableWithSeats, VenueTheme } from "@/lib/types";

/** The chip a home card shows: "Tonight" is an upcoming event whose date is today. */
export type HomeEventState = "upcoming" | "tonight" | "finished";

/**
 * An event's home state, derived from its date — never stored.
 *
 * Details Wave 2, Slice 4: the Upcoming | Finished boundary is
 * the event DATE passed at the venue (Africa/Cairo — the shared
 * calendarDaysUntil rule the dashboard headline and assistant
 * panel already agree on), not the start instant. An event
 * earlier today is still "tonight" all evening — the host is
 * running it, not archiving it — and it moves to Finished only
 * when the venue's calendar day turns. Finished therefore never
 * appears in Upcoming, on any runtime timezone.
 *
 * An unreadable date reads "upcoming" (the eventState precedent):
 * a card the host can still open beats one silently archived.
 */
export function homeEventState(
  event: { date: string },
  now = new Date(),
): HomeEventState {
  const days = calendarDaysUntil(event.date, now);
  if (days === null || days > 0) return "upcoming";
  return days === 0 ? "tonight" : "finished";
}

/** Freshly loaded counts for one card — null when they could not be loaded fresh. */
export interface HomeEventCounts {
  invited: number;
  confirmed: number;
  arrived: number;
  /** People still to reply / declined / waiting approval (server
   *  stats, same read as confirmed) — readiness needs all three:
   *  pending-approval-only is waiting, all-declined is add-guests. */
  pending?: number;
  declined?: number;
  pendingApproval?: number;
}

/**
 * Ordered-system readiness (Shady 2026-12-13), derived from real
 * counts only — never a fake draft/live state while the lock
 * flag is OFF: no guests yet (guided next step), invitations out
 * (waiting), or guests confirming (taking shape).
 */
export type HomeReadiness = "add-guests" | "waiting" | "taking-shape";
export function homeReadiness(counts: HomeEventCounts | null): HomeReadiness | null {
  if (!counts) return null;
  if (counts.confirmed > 0) return "taking-shape";
  if ((counts.pending ?? 0) > 0 || (counts.pendingApproval ?? 0) > 0) return "waiting";
  // Nobody confirmed and nobody left to reply: no guests yet, or
  // everyone declined — the next step is adding guests either way,
  // never "invitations out, replies on their way".
  if (counts.pending !== undefined) return "add-guests";
  return counts.invited === 0 ? "add-guests" : "waiting";
}

export interface HomeEvent {
  id: string;
  /**
   * The preset label the event was created as (migration 016), or
   * null when never recorded. Presentation only: /home derives
   * its persona variant from the account's types + explicit
   * business signals (home-persona.ts) — capability still follows
   * the data, never this label.
   */
  eventType: string | null;
  /** Private client label (Wave 3 Slice 4) — owner-only, never public. */
  clientLabel: string | null;
  name: string;
  date: string;
  /** Localised venue name, or null for a seatless (no-hall) event. */
  venueName: string | null;
  /**
   * Step 7 (integration round, F P3): the venue id, or null for a
   * seatless event — the card's mini twin map looks its layout up
   * by this id in the page's scoped venue map. Null reads no map.
   */
  venueId: string | null;
  state: HomeEventState;
  /** Null = stats could not be loaded fresh: the card shows date/status only. */
  counts: HomeEventCounts | null;
}

/**
 * Step 7 (integration round, F P3): one venue's mini-map data for
 * a /home card or template row — the table-only preview (the
 * /events/new S-14 shape: tables carry seat counts, no seat
 * objects), the venue's own theme, and its hall features. The
 * page builds the map ONLY for venue ids its own events and
 * templates reference — a custom venue belonging to another
 * host's event never rides in the payload (the v2.4.1 rule: no
 * custom venue reaches a page that does not own it).
 */
export interface HomeVenueMap {
  tables: TableWithSeats[];
  theme: VenueTheme;
  features: HallFeature[] | null;
}

export type HomeNeedKind = "approvals" | "nonResponders" | "deadline";

/**
 * One "Needs you" item: structured, not pre-formatted — the page
 * formats the label with the dictionary (both languages) and the
 * event name travels as host-typed data, shown as typed.
 */
export interface HomeNeed {
  kind: HomeNeedKind;
  eventId: string;
  eventName: string;
  /** People count for approvals / nonResponders. */
  count?: number;
  /** ISO date-time for the deadline kind. */
  date?: string;
}

export interface OrganizerHome {
  /** Upcoming events, soonest first (tonight first when it is tonight). */
  upcoming: HomeEvent[];
  /** Finished events, most recent first — the reuse source, not second-class. */
  past: HomeEvent[];
  /** "Needs you" items across the upcoming events, in event order. */
  needs: HomeNeed[];
}

type StatsLoader = (eventId: string) => Promise<{
  confirmed: number;
  arrived: number;
  pendingApproval: number;
  pending: number;
  declined?: number;
  invited?: number;
}>;

/**
 * Pure assembly: a visible-events list + a stats loader → the home.
 * Exported so tests can prove the honest-counts fallback (a loader
 * that throws for one event) without breaking a real database.
 *
 * `venueNames` carries already-localised venue names by venue id;
 * an event whose venue is absent from the map (no hall, or an
 * unknown venue) reads venueName null.
 */
export async function assembleOrganizerHome(
  visible: (PublicEvent & { guestCount: number })[],
  venueNames: Map<string, string>,
  loadStats: StatsLoader,
  clientLabels: Map<string, string> = new Map(),
): Promise<OrganizerHome> {
  // The demo is the public front door, never organizer history.
  const owned = visible.filter((e) => e.id !== DEMO_EVENT_ID);
  const byDateAsc = (a: { date: string }, b: { date: string }) =>
    new Date(a.date).getTime() - new Date(b.date).getTime();

  const upcomingRows = owned
    .filter((e) => homeEventState(e) !== "finished")
    .sort(byDateAsc);
  const pastRows = owned
    .filter((e) => homeEventState(e) === "finished")
    .sort((a, b) => byDateAsc(b, a));

  interface FullStats {
    confirmed: number;
    arrived: number;
    pendingApproval: number;
    pending: number;
    declined?: number;
    invited?: number;
  }

  async function toHomeEvent(
    event: PublicEvent & { guestCount: number },
  ): Promise<{ card: HomeEvent; stats: FullStats | null }> {
    // One fresh read serves the card counts AND the "Needs you"
    // items — two reads could disagree, and a second query per
    // event is waste on a page that lists every event.
    let stats: FullStats | null = null;
    try {
      stats = await loadStats(event.id);
    } catch {
      // A count that cannot be loaded fresh is omitted, never faked.
      stats = null;
    }
    return {
      card: {
        id: event.id,
        eventType: event.eventType ?? null,
        clientLabel: clientLabels.get(event.id) ?? null,
        name: event.name,
        date: event.date,
        venueName: event.venueId
          ? (venueNames.get(event.venueId) ?? null)
          : null,
        venueId: event.venueId ?? null,
        state: homeEventState(event),
        counts: stats
          ? {
              invited: stats.invited ?? event.guestCount, confirmed: stats.confirmed,
              arrived: stats.arrived, pending: stats.pending,
              declined: stats.declined, pendingApproval: stats.pendingApproval,
            }
          : null,
      },
      stats,
    };
  }

  const upcoming: HomeEvent[] = [];
  const needs: HomeNeed[] = [];
  for (const event of upcomingRows) {
    const { card, stats } = await toHomeEvent(event);
    upcoming.push(card);
    // "Needs you" needs the stats: when the read failed, the
    // stats-based items are skipped (unknown, not zero) — but the
    // deadline item comes from the event row and survives.
    if (stats) {
      if (stats.pendingApproval > 0) {
        needs.push({
          kind: "approvals",
          eventId: event.id,
          eventName: event.name,
          count: stats.pendingApproval,
        });
      }
      if (stats.pending > 0) {
        needs.push({
          kind: "nonResponders",
          eventId: event.id,
          eventName: event.name,
          count: stats.pending,
        });
      }
    }
    // The dashboard's NeedsYou shows the deadline whenever one is
    // set and parseable — the home follows the same rule, so a host
    // who set a deadline sees it here too.
    if (event.numbersDeadline) {
      const d = new Date(event.numbersDeadline);
      if (!Number.isNaN(d.getTime())) {
        needs.push({
          kind: "deadline",
          eventId: event.id,
          eventName: event.name,
          date: event.numbersDeadline,
        });
      }
    }
  }

  const past: HomeEvent[] = [];
  for (const event of pastRows) {
    const { card } = await toHomeEvent(event);
    past.push(card);
  }

  return { upcoming, past, needs };
}

/**
 * The organizer home for one account, loaded fresh on every call.
 * `accountId` is the ONLY input — there is no secret, no query
 * param, no way for a caller to widen the scope.
 */
export async function getOrganizerHome(
  accountId: string,
  lang: Lang,
): Promise<OrganizerHome> {
  const visible = await listVisibleEvents(accountId);
  const venueNames = new Map(
    (await listVenues()).map((v) => [v.id, venueName(v, lang)]),
  );
  const clientLabels = await getClientLabels(
    accountId,
    visible.map((e) => e.id),
  );
  return assembleOrganizerHome(visible, venueNames, async (eventId) => {
    const s = await eventStats(eventId);
    return {
      confirmed: s.confirmed,
      arrived: s.arrived,
      pendingApproval: s.pendingApproval,
      pending: s.pending,
      declined: s.declined,
      invited: s.invited,
    };
  }, clientLabels);
}

/**
 * Format one "Needs you" item's label in the current language.
 * Kept beside the data (not in the page) so the shape of every
 * item is pinned in one place; the event name stays host-typed
 * data, shown as typed.
 */export function formatHomeNeed(
  need: HomeNeed,
  dict: {
    needsApprovals: string;
    needsApprovalsOne: string;
    needsNonResponders: string;
    needsNonRespondersOne: string;
    needsDeadline: string;
  },
  lang: Lang,
): string {
  if (need.kind === "approvals") {
    return formatNeedsCount(need.count ?? 0, dict.needsApprovalsOne, dict.needsApprovals);
  }
  if (need.kind === "nonResponders") {
    return formatNeedsCount(need.count ?? 0, dict.needsNonRespondersOne, dict.needsNonResponders);
  }
  return dict.needsDeadline.replace(
    "{date}",
    formatEventDate(new Date(need.date ?? ""), lang),
  );
}

/* ------------------------------------------------------------------ */
/* Templates on the home (Phase 4, O3)                                 */
/* ------------------------------------------------------------------ */

/**
 * The signed-in account's own templates, for the "My templates"
 * section on /home — the same private list GET /api/templates
 * returns, through the same listTemplates (an account sees its own
 * rows only; another account's templates 404 elsewhere and never
 * appear here). The demo can never be templated
 * (the POST /api/templates route refuses it — step 2, 2e), so no demo template can
 * ever surface. A template saved from a secret host link (owner
 * NULL) is NOT in an account's list — the host sees it from the
 * source event's dashboard, as before; the home does not widen
 * any scope, it only surfaces the account's own library.
 *
 * Summaries only: the snapshot photo never rides in a list
 * (the TemplateSummary precedent).
 */
export async function getHomeTemplates(
  accountId: string,
): Promise<TemplateSummary[]> {
  // Step 6 (E P6/P7): the home rows show the created date and the
  // source-event name too — enriched here, like the list endpoint.
  return attachSourceEventNames(
    (await listTemplates(accountId, null)).map(templateSummary),
  );
}

