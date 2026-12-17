/**
 * Focus order + organizer business rollups — CLIENT-SAFE (pure).
 *
 * Slice I (Shady 2026-12-15 13:00-13:01 EET): henna and the
 * stranger occasions are not necessary up front — deprioritise
 * them as quiet options, never delete them. The core four —
 * wedding, company, conference, halls — come first everywhere:
 * landing doors, nav, gallery families. The organizer world
 * (account home, clients, halls, calendar, team, repeat
 * nights) is front and centre, not a footer link.
 *
 * The rollups below read only what the account home already
 * loads fresh (its own events + private client labels): no new
 * query, no widened scope, no invented numbers. A client is a
 * label the organizer typed; unlabelled events simply have no
 * client row yet.
 */

export const CORE_PERSONA_IDS = [
  "weddings",
  "companies",
  "conferences",
  "halls",
] as const;

/** Starters that lead every gallery; halls leads as its own entry. */
export const CORE_STARTER_KEYS = ["wedding", "annual-dinner", "conference"] as const;

/**
 * Quiet occasions: still one deliberate tap away (sample +
 * start intact), collapsed under the core — never deleted,
 * never competing with the core four for the first screen.
 */
export const QUIET_OCCASION_KEYS = [
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  // No baby on the invitation niche surface (Shady 2026-12-17
  // evening): its starter/event support keeps working, it is
  // simply not sold here.
] as const;

export interface BusinessEvent {
  id: string;
  name: string;
  date: string;
  clientLabel: string | null;
  state: "upcoming" | "tonight" | "finished";
}

export interface ClientRow {
  label: string;
  upcoming: number;
  finished: number;
  /** Soonest upcoming night for this client, or null. */
  nextDate: string | null;
  nextEventId: string | null;
}

/** Clients, busiest upcoming first — the repeat-business view. */
export function clientsRollup(events: readonly BusinessEvent[]): ClientRow[] {
  const byLabel = new Map<string, ClientRow>();
  for (const event of events) {
    const label = event.clientLabel?.trim();
    if (!label) continue;
    const row = byLabel.get(label) ?? {
      label,
      upcoming: 0,
      finished: 0,
      nextDate: null,
      nextEventId: null,
    };
    if (event.state === "finished") {
      row.finished += 1;
    } else {
      row.upcoming += 1;
      if (row.nextDate === null || event.date < row.nextDate) {
        row.nextDate = event.date;
        row.nextEventId = event.id;
      }
    }
    byLabel.set(label, row);
  }
  return [...byLabel.values()].sort((a, b) => {
    if (b.upcoming !== a.upcoming) return b.upcoming - a.upcoming;
    if (a.nextDate && b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    if (a.nextDate) return -1;
    if (b.nextDate) return 1;
    return b.finished - a.finished;
  });
}

export interface CalendarMonth {
  /** "2027-03" — the page localises the month name. */
  monthKey: string;
  items: BusinessEvent[];
}

/** The coming nights as a calendar strip: soonest first, month-grouped. */
export function calendarStrip(
  events: readonly BusinessEvent[],
  limit = 6,
): CalendarMonth[] {
  const upcoming = events
    .filter((e) => e.state !== "finished")
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
  const months: CalendarMonth[] = [];
  for (const event of upcoming) {
    const monthKey = event.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.monthKey === monthKey) last.items.push(event);
    else months.push({ monthKey, items: [event] });
  }
  return months;
}

/** Repeat nights: the most recent finished events, ready to duplicate. */
export function repeatCandidates(
  events: readonly BusinessEvent[],
  limit = 3,
): BusinessEvent[] {
  return events
    .filter((e) => e.state === "finished")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}
