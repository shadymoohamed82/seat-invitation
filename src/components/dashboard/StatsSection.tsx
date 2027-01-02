"use client";

/**
 * Dashboard stats, after the deletion (design transformation B).
 * The four KPI cards, their share bars, the night visualisation
 * and the attendance card repeated the same people four ways —
 * all deleted. Reply counts live once, as one summary line in
 * Guests & replies (GuestManager). Seat shortfalls moved into
 * the one Needs-you list (Design40 S1). What remains here is
 * only the demo sample note and the stale-data line.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";
import { VerdictLine } from "@/components/shared/room-state";
import { formatCount } from "@/lib/i18n-client";
import cmd from "@/components/organizer/command-center.module.css";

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
 * The Home room's ONE verdict line (Design40): the headline when
 * the counts earn one, else the caller's phase line — never both,
 * and it replaces the purpose line instead of stacking with it.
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
  const { dict, lang } = useLang();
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
    <VerdictLine dataAttrs={{ "data-night-headline": true }}>
      {headline.key === "nightBeginsIn"
        ? dict.nightBeginsIn.replace("{days}", formatCount(headline.days, lang))
        : dict[headline.key]}
    </VerdictLine>
  );
}

/**
 * Age buckets for the freshness label. Null is "just now" (under
 * a minute, or a clock-skew future stamp); past that the label
 * must decay — "Updated 5 minutes ago", hours, then days — never
 * freeze at "just now" while the tab sits hidden, the laptop
 * sleeps, or the phase-aware poller has stopped (12 h after
 * start) and nothing will ever re-render this line on its own.
 */
export function updatedAge(
  lastUpdatedAt: number,
  now: number,
): { value: number; unit: "minute" | "hour" | "day" } | null {
  const ageMs = now - lastUpdatedAt;
  if (ageMs < 60_000) return null;
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return { value: minutes, unit: "minute" };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { value: hours, unit: "hour" };
  return { value: Math.floor(hours / 24), unit: "day" };
}

/** Milliseconds until the age bucket next changes — the one
 *  local timer is aimed there, phase-aware by bucket (a minute
 *  while young, an hour, then a day), never a per-second tick
 *  and never a fetch: decay costs no polling. */
export function nextAgeTickMs(lastUpdatedAt: number, now: number): number {
  const age = updatedAge(lastUpdatedAt, now);
  const unitMs = age === null ? 60_000
    : age.unit === "minute" ? 60_000
    : age.unit === "hour" ? 3_600_000
    : 86_400_000;
  const boundary = lastUpdatedAt + ((age?.value ?? 0) + 1) * unitMs;
  return Math.max(250, boundary - now);
}

/**
 * The one freshness line: stale data is named with its time and a
 * Try again, fresh data says so — and "fresh" decays honestly
 * with the age of the last load (above). Rooms other than Home
 * pass staleOnly — they name staleness when it happens and stay
 * silent (no repeated freshness label) while the poll is healthy.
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
  // Decay driver: one local timer aimed at the next age-bucket
  // boundary (plus a visibility return, so a slept/hidden tab
  // re-reads the clock the moment it is seen again). It only
  // re-renders this line — no fetch, no extra polling cost. The
  // stale and staleOnly lines need no timer: stale already names
  // its absolute time, staleOnly stays silent while healthy.
  const [tickCount, setTick] = useState(0);
  const decaying = !pollStale && !staleOnly && lastUpdatedAt !== null;
  useEffect(() => {
    if (!decaying || lastUpdatedAt === null) return;
    const tick = () => setTick((n) => n + 1);
    const timer = window.setTimeout(
      tick,
      nextAgeTickMs(lastUpdatedAt, Date.now()),
    );
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // tickCount re-arms the timer for the NEXT boundary each time
    // one fires — decay keeps stepping, one timer at a time.
  }, [decaying, lastUpdatedAt, tickCount]);
  if (staleOnly && !pollStale) return null;
  const staleTime =
    lastUpdatedAt === null
      ? null
      : new Date(lastUpdatedAt).toLocaleTimeString(
          lang === "ar" ? "ar-EG" : "en-GB",
          { hour: "2-digit", minute: "2-digit" },
        );
  if (staleTime === null && !pollStale) return null;
  // Age read at paint, so any re-render is honest even before
  // the boundary timer fires. Intl relative time carries the
  // Arabic plural forms (دقيقة / دقيقتين / دقائق) — no hand-rolled
  // grammar to get wrong.
  const age = lastUpdatedAt === null ? null : updatedAge(lastUpdatedAt, Date.now());
  const freshLabel = age === null
    ? dict.dashboardUpdatedJustNow
    : dict.dashboardUpdatedAgo.replace(
        "{ago}",
        new Intl.RelativeTimeFormat(lang === "ar" ? "ar-EG" : "en", {
          numeric: "always",
        }).format(-age.value, age.unit),
      );
  return (
    <p className="chrome-ink-3 mt-1 text-xs" role="status">
      {pollStale
        ? staleTime !== null
          ? dict.dashboardStale.replace("{time}", staleTime)
          : dict.loadFailedTitle
        : freshLabel}
      {pollStale && onRetry && (
        <>
          {" "}
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center px-2 font-semibold underline underline-offset-2"
          >
            {dict.tryAgain}
          </button>
        </>
      )}
    </p>
  );
}

/**
 * Product41 command counters: the fact line as scannable unit
 * counters (big tabular number + unit words from the same fact*
 * dictionary strings, so people/invitations never mix and EN/AR
 * grammar stays dictionary-owned). Zero segments are absent —
 * never a wall of zeros; all-zero renders nothing (the verdict
 * and Needs-you already say "add guests").
 */
export function CommandCounters({ stats }: { stats: DashboardStats }) {
  const { dict, lang } = useLang();
  const unit = (many: string) => many.replace("{count}", "").trim();
  const rows = [
    { n: stats.confirmed, label: unit(dict.factConfirmedMany) },
    { n: stats.pending, label: unit(dict.factPendingMany) },
    { n: stats.declined, label: unit(dict.factDeclinedMany) },
    { n: stats.arrived, label: unit(dict.factArrivedMany) },
  ].filter((r) => r.n > 0);
  if (rows.length === 0 && stats.sampleGuests === 0) return null;
  return (
    <div data-command-counters className={cmd.counters}>
      {stats.sampleGuests > 0 && (
        <p className="chrome-ink-2 w-full text-sm">{dict.demoSampleCountsNote.replace("{count}", formatCount(stats.sampleGuests, lang))}</p>
      )}
      {rows.map((r) => (
        <p key={r.label} className={cmd.counter}>
          <b>{formatCount(r.n, lang)}</b>
          <span>{r.label}</span>
        </p>
      ))}
    </div>
  );
}

export default function StatsSection({
  stats,
  lastUpdatedAt = null,
  pollStale = false,
  onRetry,
}: {
  stats: DashboardStats;
  lastUpdatedAt?: number | null;
  pollStale?: boolean;
  /** Re-runs the dashboard load in place when the data is stale. */
  onRetry?: () => void;
}) {
  const { dict, lang } = useLang();
  return (
    <>
      {stats.sampleGuests > 0 && (
        <p className="chrome-ink-2 mt-4 text-sm">
          {dict.demoSampleCountsNote.replace("{count}", formatCount(stats.sampleGuests, lang))}
        </p>
      )}
      <StaleDataLine lastUpdatedAt={lastUpdatedAt} pollStale={pollStale} onRetry={onRetry} />
    </>
  );
}
