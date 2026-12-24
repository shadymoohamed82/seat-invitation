"use client";

/**
 * Dashboard stats, after the deletion (design transformation B).
 * The four KPI cards, their share bars, the night visualisation
 * and the attendance card repeated the same people four ways —
 * all deleted. Reply counts live once, as one summary line in
 * Guests & replies (GuestManager). What remains here is only
 * what is an exception, not a count: parties holding fewer seats
 * than they need, the demo sample note, and the stale-data line.
 */
import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";

export interface DashboardStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
  pendingApproval: number;
  sampleGuests: number;
  shortfalls: {
    guestId: string;
    guestName: string;
    partySize: number;
    bookedSeats: number;
    missing: number;
  }[];
}

export type NightHeadline =
  | { key: "hallFillingUp" }
  | { key: "nightHeadlineArriving" }
  | { key: "nightHeadlineEveryone" }
  | { key: "nightBeginsIn"; days: number }
  | { key: "nightBeginsTomorrow" }
  | { key: "nightBeginsTonight" };

export function nightHeadline(input: {
  invited: number;
  arrived: number;
  declined: number;
  eventDate: string;
  hasSeating: boolean;
  now?: number;
}): NightHeadline | null {
  const expected = input.invited - input.declined;
  if (expected > 0 && input.arrived >= expected)
    return { key: "nightHeadlineEveryone" };
  const filling = input.invited > 0 && input.arrived / input.invited >= 0.25;
  if (filling)
    return { key: input.hasSeating ? "hallFillingUp" : "nightHeadlineArriving" };
  if (input.arrived > 0) return null;
  // The one shared calendar-day count (src/lib/shared/days-to-go.ts)
  // — the assistant panel reads the same helper, so the two surfaces
  // can never disagree again. Signed: a past date stays silent.
  const days = calendarDaysUntil(input.eventDate, input.now ?? Date.now());
  if (days === null || days < 0) return null;
  if (days === 0) return { key: "nightBeginsTonight" };
  if (days === 1) return { key: "nightBeginsTomorrow" };
  return { key: "nightBeginsIn", days };
}

/**
 * The Home room's one emotion line: the night headline when the
 * counts earn one, else the caller's phase line — never both,
 * never a second count surface beside GuestsSummary.
 */
export function NightHeadlineLine({
  stats,
  eventDate,
  hasSeating,
  fallback,
}: {
  stats: DashboardStats | null;
  eventDate: string;
  hasSeating: boolean;
  fallback: ReactNode;
}) {
  const { dict } = useLang();
  const headline = stats
    ? nightHeadline({
        invited: stats.invited,
        arrived: stats.arrived,
        declined: stats.declined,
        eventDate,
        hasSeating,
      })
    : null;
  if (!headline) return <>{fallback}</>;
  return (
    <p data-night-headline className="mt-4 text-[20px] font-semibold leading-snug">
      {headline.key === "nightBeginsIn"
        ? dict.nightBeginsIn.replace("{days}", String(headline.days))
        : dict[headline.key]}
    </p>
  );
}

/**
 * The one freshness line: stale data is named with its time and a
 * Try again, fresh data says so. Rooms other than Home pass
 * staleOnly — they name staleness when it happens and stay silent
 * (no repeated "Updated just now") while the data is current.
 */
export function StaleDataLine({
  lastUpdatedAt = null,
  pollStale = false,
  onRetry,
  staleOnly = false,
}: {
  lastUpdatedAt?: number | null;
  pollStale?: boolean;
  onRetry?: () => void;
  staleOnly?: boolean;
}) {
  const { dict, lang } = useLang();
  if (staleOnly && !pollStale) return null;
  const staleTime =
    lastUpdatedAt === null
      ? null
      : new Date(lastUpdatedAt).toLocaleTimeString(
          lang === "ar" ? "ar-EG" : "en-GB",
          { hour: "2-digit", minute: "2-digit" },
        );
  if (staleTime === null && !pollStale) return null;
  return (
    <p className="chrome-ink-3 mt-1 text-xs" role="status">
      {pollStale
        ? staleTime !== null
          ? dict.dashboardStale.replace("{time}", staleTime)
          : dict.loadFailedTitle
        : dict.dashboardUpdatedJustNow}
      {pollStale && onRetry && (
        <>
          {" "}
          <button
            type="button"
            onClick={onRetry}
            className="font-semibold underline underline-offset-2"
          >
            {dict.tryAgain}
          </button>
        </>
      )}
    </p>
  );
}

export default function StatsSection({
  stats,
  lastUpdatedAt = null,
  pollStale = false,
  hasSeating = true,
  onRetry,
}: {
  stats: DashboardStats;
  theme?: unknown;
  lastUpdatedAt?: number | null;
  pollStale?: boolean;
  hasSeating?: boolean;
  eventDate?: string;
  /** Re-runs the dashboard load in place when the data is stale. */
  onRetry?: () => void;
}) {
  const { dict } = useLang();
  return (
    <>
      {stats.sampleGuests > 0 && (
        <p className="chrome-ink-2 mt-4 text-sm">
          {dict.demoSampleCountsNote.replace("{count}", String(stats.sampleGuests))}
        </p>
      )}
      <StaleDataLine lastUpdatedAt={lastUpdatedAt} pollStale={pollStale} onRetry={onRetry} />
      {hasSeating && stats.shortfalls.length > 0 && (
        <div className="chrome-border mt-6 border-t pt-4">
          <p className="text-sm font-semibold">{dict.shortfallsTitle}</p>
          <ul className="chrome-ink-2 mt-2 space-y-1 text-sm">
            {stats.shortfalls.map((s) => (
              <li key={s.guestId}>
                {dict.shortfallLine
                  .replace("{name}", s.guestName)
                  .replace("{booked}", String(s.bookedSeats))
                  .replace("{party}", String(s.partySize))
                  .replace("{missing}", String(s.missing))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
