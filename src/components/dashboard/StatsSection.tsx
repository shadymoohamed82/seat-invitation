"use client";

/** Stat cards + the "hall is filling up" attendance bar (dashboard). */
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { countCheckins } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";
import { calendarDaysUntil } from "@/lib/shared/days-to-go";
import NightViz from "./NightViz";
import { SansDigits } from "@/components/ui";

export interface DashboardStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
  /** Guests who asked in on the general link and wait for approval. */
  pendingApproval: number;
  /** Living Demo (migration 020): how many guests are the demo's
   * labelled samples — 12 on the demo, 0 everywhere else. The
   * counts note under the cards renders this number, never a
   * hardcoded 12. */
  sampleGuests: number;
  /** Confirmed guests holding fewer seats than their party (v2.5, A2). */
  shortfalls: {
    guestId: string;
    guestName: string;
    partySize: number;
    bookedSeats: number;
    missing: number;
  }[];
}

/**
 * L-03, pure so the test can prove it without a DOM: which of the
 * four headline counts moved between two polls. Only a changed
 * numeral flashes — an unchanged count never does.
 */
export function changedStatKeys(
  prev: Pick<DashboardStats, "invited" | "confirmed" | "declined" | "pending"> | null,
  next: Pick<DashboardStats, "invited" | "confirmed" | "declined" | "pending">,
): ("invited" | "confirmed" | "declined" | "pending")[] {
  if (!prev) return [];
  const keys = ["invited", "confirmed", "declined", "pending"] as const;
  return keys.filter((k) => prev[k] !== next[k]);
}

/**
 * Step 8 (F P2, D7 decided: option 1, the state-aware set) — the
 * dashboard night headline, pure so the test can prove it without
 * a DOM. The key is a dictionary key (days rides alongside for the
 * "begins in N days" form); null = no headline — the attendance
 * line underneath already says what is true.
 *
 * Order matters: everyone-inside wins over filling; filling wins
 * over the future-night line; the future-night line runs ONLY
 * while nobody has arrived (once the first guest is in, the night
 * has begun — the headline must not claim it begins in N days).
 * The honest zero-state rules stay: at 0 arrivals the dashboard
 * never claims the hall is filling up.
 */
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
 * Design3 slice 1, pure: a KPI's share of invited people, for the
 * share bar under the number. Derived from real stats only — no
 * trend, no invented series. Clamped 0–100, zero-safe.
 */
export function statSharePct(value: number, invited: number): number {
  if (invited <= 0 || value <= 0) return 0;
  return Math.min(100, Math.round((value / invited) * 100));
}

function StatCard({
  label,
  value,
  accent,
  theme: _theme,
  unit,
  flash,
  sharePct,
  shareLabel,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
  theme: VenueTheme;
  unit: string;
  /** L-03: this numeral changed on the last poll — flash gold once. */
  flash?: boolean;
  /** Design3: share of invited (0–100) for the bar; label is copy. */
  sharePct: number;
  shareLabel: string;
}) {
  return (
    <div>
      {/* Numbers are sans, never serif: Cormorant Garamond's 1 and 0
          read as I and O at a glance, and these four numbers are the
          first thing a host reads. Tabular figures keep them aligned. */}
      {/* L-03: key={value} restarts the 200 ms gold flash whenever
          the value itself changes — the flash is the poll diff made
          visible, never a timer. */}
      <p
        key={String(value)}
        className={`font-sans text-4xl font-bold leading-none tabular-nums ${flash ? "stat-flash" : ""}`}
      >
        {value}
      </p>
      <p className={`eyebrow mt-2 ${accent ? "eyebrow-gold" : "chrome-ink-2"}`}>{label}</p>
      {/* F-2 (§2c): the stat cards count PEOPLE, not guest rows —
          the unit sits under the label, so "4 invited" next to
          "3 guests haven't replied" in Needs you is never read as
          the same 3 people counted twice. */}
      <p className="caps chrome-ink-3 mt-1 text-[10px]">{unit}</p>
      <div className="stat-share">
        <span className="stat-share-track" aria-hidden>
          <i style={{ width: `${sharePct}%` }} />
        </span>
        <p className="chrome-ink-3 mt-1.5 text-[11px] font-semibold tabular-nums">
          <span dir="ltr">{sharePct}%</span> {shareLabel}
        </p>
      </div>
    </div>
  );
}

export default function StatsSection({
  stats,
  theme,
  lastUpdatedAt = null,
  pollStale = false,
  /** Phase 3 (M5): false for a seatless event — the hall-fill widget
      becomes an attendance card (no "hall" wording), and the
      shortfalls block hides (a shortfall is a seating concept). */
  hasSeating = true,
  /** Step 8 (F P2): the event date — the night headline needs it
      for the "begins in N days" state. Optional: without a date
      there is no headline, and the attendance line underneath
      still says what is true. */
  eventDate,
}: {
  stats: DashboardStats;
  theme: VenueTheme;
  /** L-03: when the last successful load landed (null = unknown). */
  lastUpdatedAt?: number | null;
  /** L-03: the 3 s poll has failed since the last good load. */
  pollStale?: boolean;
  hasSeating?: boolean;
  eventDate?: string;
}) {
  const { dict, lang } = useLang();
  // L-03: the flash set is the diff between the previous poll's
  // counts and this render's — computed in an effect so the render
  // itself stays pure, and cleared on the next poll with no change.
  const prevStatsRef = useRef<Pick<
    DashboardStats,
    "invited" | "confirmed" | "declined" | "pending"
  > | null>(null);
  const [flashKeys, setFlashKeys] = useState<
    ("invited" | "confirmed" | "declined" | "pending")[]
  >([]);
  useEffect(() => {
    setFlashKeys(changedStatKeys(prevStatsRef.current, stats));
    prevStatsRef.current = stats;
  }, [stats]);
  // v2.5 (B): "The hall is filling up" at 2 check-ins was a lie — it
  // now needs a quarter of the hall through the door. Below that the
  // dashboard says check-ins have started, honestly.
  const filling =
    stats.invited > 0 && stats.arrived / stats.invited >= 0.25;
  // Step 8 (F P2): the state-aware night headline above the stats.
  const headline =
    eventDate === undefined
      ? null
      : nightHeadline({
          invited: stats.invited,
          arrived: stats.arrived,
          declined: stats.declined,
          eventDate,
          hasSeating,
        });
  const headlineText =
    headline === null
      ? null
      : headline.key === "nightBeginsIn"
        ? dict.nightBeginsIn.replace("{days}", String(headline.days))
        : dict[headline.key];
  // L-03: the stale line names the last good data's time, in the
  // host's language (Arabic-Indic digits under ar-EG, like every
  // other time on the page). "Updated just now" is the fresh state.
  const staleTime =
    lastUpdatedAt === null
      ? null
      : new Date(lastUpdatedAt).toLocaleTimeString(
          lang === "ar" ? "ar-EG" : "en-GB",
          { hour: "2-digit", minute: "2-digit" },
        );
  return (
    <>
      {/* Step 8 (F P2): the night headline — the Screen 5 mock's
          serif moment, state-aware. The counts stay underneath;
          when no headline state applies, nothing renders here and
          the attendance line below says what is true. */}
      {headlineText !== null && (
        <h2 className="mt-6 font-serif text-[1.65rem] font-medium leading-tight sm:text-3xl">
          <span
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ background: theme.gold }}
            aria-hidden
          />
          <SansDigits text={headlineText} />
        </h2>
      )}
      <div className="stat-ledger core-stagger mt-5 grid grid-cols-2 lg:grid-cols-4">
        <StatCard label={dict.invited} value={stats.invited} theme={theme} unit={dict.statUnitPeople} flash={flashKeys.includes("invited")} sharePct={statSharePct(stats.invited, stats.invited)} shareLabel={dict.statShareOfInvited} />
        <StatCard label={dict.confirmed} value={stats.confirmed} accent theme={theme} unit={dict.statUnitPeople} flash={flashKeys.includes("confirmed")} sharePct={statSharePct(stats.confirmed, stats.invited)} shareLabel={dict.statShareOfInvited} />
        <StatCard label={dict.declined} value={stats.declined} theme={theme} unit={dict.statUnitPeople} flash={flashKeys.includes("declined")} sharePct={statSharePct(stats.declined, stats.invited)} shareLabel={dict.statShareOfInvited} />
        <StatCard label={dict.pending} value={stats.pending} theme={theme} unit={dict.statUnitPeople} flash={flashKeys.includes("pending")} sharePct={statSharePct(stats.pending, stats.invited)} shareLabel={dict.statShareOfInvited} />
      </div>
      {/* Living Demo (D-LD2): the counts note — directly under the
          counts, never a footer or tooltip. The number is counted
          from the is_sample rows, so the note stays honest if the
          seed ever changes size. Real events carry 0 and show
          nothing here. */}
      {stats.sampleGuests > 0 && (
        <p className="chrome-ink-2 mt-4 text-center text-sm">
          {dict.demoSampleCountsNote.replace("{count}", String(stats.sampleGuests))}
        </p>
      )}
      {/* L-03: the quiet live line under the counts — "Updated just
          now" after a good poll, "Showing data from …" when the poll
          has failed since. role="status" so a screen reader hears
          the change; never a spinner, never a banner. */}
      {(staleTime !== null || pollStale) && (
        <p className="chrome-ink-3 mt-1 text-center text-xs" role="status">
          {pollStale && staleTime !== null
            ? dict.dashboardStale.replace("{time}", staleTime)
            : dict.dashboardUpdatedJustNow}
        </p>
      )}
      {/* v2.28: the pending-approval count is NOT repeated here as a
          bare line — the "Needs you" strip above already shows the
          same number as a link to the queue ("{count} waiting for
          approval" → #non-responders). A second, dead copy under the
          cards read as a stray line. Phase 3 (M5): shortfalls are
          seating-only — the server already returns [] without seats,
          and the block hides here too, so a stale payload can never
          show a seatless shortfall. */}
      <div className="host-tonight-grid core-motion">
        <NightViz stats={stats} />
      {/* v1.5 (P0-2): the card uses the venue's surface, not fixed
          white — ivory text on white was unreadable on Summit Hall.
          Step 8 (F P4): the attendance card is a LIVE card — the
          dark night surface with a gold hairline, not the admin
          cream. The bar track is translucent ivory so it reads on
          the dark surface (the venue ink was near-invisible here). */}
      <div className="card-live p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">{dict.attendance}</span>
          <span className="font-sans text-2xl font-bold tabular-nums" dir="ltr">
            {stats.attendancePct}%
          </span>
        </div>
        <div
          className="mt-2 h-2.5 overflow-hidden rounded-full"
          style={{ background: "var(--live-track)" }}
        >
          <div
            className="attendance-fill h-full w-full rounded-full"
            style={{
              transform: `scaleX(${Math.min(100, Math.max(0, stats.attendancePct)) / 100})`,
              background: theme.gold,
            }}
          />
        </div>
        {/* v2.4 (item 2): at zero arrivals "The hall is filling up" is
            a lie — the dashboard says nobody has checked in yet. The
            audit also re-checked the other dashboard lines at zero:
            Still waiting / VIP / Swap / Links already say "No guests
            yet" (v1.5 P1-2); this was the last one that lied.
            Phase 3 (M5): without seating this is an ATTENDANCE card —
            "arrived / invited", no "hall" wording. The "hall is
            filling up" line never renders for a seatless event. */}
        <p className="mt-2 text-sm" style={{ color: "var(--neutral-11)" }}>
          {stats.arrived === 0
            ? dict.noCheckInsYet
            : !hasSeating
              ? dict.attendanceArrivedOf
                  .replace("{arrived}", String(stats.arrived))
                  .replace("{total}", String(stats.invited - stats.declined))
              : filling
                ? `${dict.hallFillingUp} · ${countCheckins(stats.arrived, lang)}`
                : `${dict.checkinsStarted} · ${countCheckins(stats.arrived, lang)}`}
        </p>
      </div>
      </div>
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
