"use client";

/** Stat cards + the "hall is filling up" attendance bar (dashboard). */
import { useLang } from "@/components/LanguageProvider";
import { countCheckins } from "@/lib/i18n-client";
import type { VenueTheme } from "@/lib/types";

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
  /** Confirmed guests holding fewer seats than their party (v2.5, A2). */
  shortfalls: {
    guestId: string;
    guestName: string;
    partySize: number;
    bookedSeats: number;
    missing: number;
  }[];
}

function StatCard({
  label,
  value,
  accent,
  theme,
  unit,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
  theme: VenueTheme;
  unit: string;
}) {
  return (
    <div
      className="rounded-2xl border p-4 text-center shadow-sm"
      style={{ background: theme.surface, borderColor: accent ? "#C9A227" : "#C9A22733" }}
    >
      {/* Numbers are sans, never serif: Cormorant Garamond's 1 and 0
          read as I and O at a glance, and these four numbers are the
          first thing a host reads. Tabular figures keep them aligned. */}
      <p className="font-sans text-4xl font-bold leading-none tabular-nums">{value}</p>
      <p className="eyebrow mt-2 opacity-70">{label}</p>
      {/* F-2 (§2c): the stat cards count PEOPLE, not guest rows —
          the unit sits under the label, so "4 invited" next to
          "3 guests haven't replied" in Needs you is never read as
          the same 3 people counted twice. */}
      <p className="caps mt-1 text-[10px] opacity-50">{unit}</p>
    </div>
  );
}

export default function StatsSection({
  stats,
  theme,
}: {
  stats: DashboardStats;
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  // v2.5 (B): "The hall is filling up" at 2 check-ins was a lie — it
  // now needs a quarter of the hall through the door. Below that the
  // dashboard says check-ins have started, honestly.
  const filling =
    stats.invited > 0 && stats.arrived / stats.invited >= 0.25;
  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={dict.invited} value={stats.invited} theme={theme} unit={dict.statUnitPeople} />
        <StatCard label={dict.confirmed} value={stats.confirmed} accent theme={theme} unit={dict.statUnitPeople} />
        <StatCard label={dict.declined} value={stats.declined} theme={theme} unit={dict.statUnitPeople} />
        <StatCard label={dict.pending} value={stats.pending} theme={theme} unit={dict.statUnitPeople} />
      </div>
      {/* v2.28: the pending-approval count is NOT repeated here as a
          bare line — the "Needs you" strip above already shows the
          same number as a link to the queue ("{count} waiting for
          approval" → #non-responders). A second, dead copy under the
          cards read as a stray line. */}
      {stats.shortfalls.length > 0 && (
        <div
          className="mt-3 rounded-2xl border p-4"
          style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
        >
          <p className="text-sm font-semibold">{dict.shortfallsTitle}</p>
          <ul className="mt-2 space-y-1 text-sm opacity-80">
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
      {/* v1.5 (P0-2): the card uses the venue's surface, not fixed
          white — ivory text on white was unreadable on Summit Hall. */}
      <div
        className="mt-3 rounded-2xl border p-4"
        style={{ background: theme.surface, borderColor: `${theme.gold}44` }}
      >
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">{dict.attendance}</span>
          <span className="font-sans text-2xl font-bold tabular-nums" dir="ltr">
            {stats.attendancePct}%
          </span>
        </div>
        <div
          className="mt-2 h-2.5 overflow-hidden rounded-full"
          style={{ background: `${theme.ink}22` }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${stats.attendancePct}%`, background: theme.gold }}
          />
        </div>
        {/* v2.4 (item 2): at zero arrivals "The hall is filling up" is
            a lie — the dashboard says nobody has checked in yet. The
            audit also re-checked the other dashboard lines at zero:
            Still waiting / VIP / Swap / Links already say "No guests
            yet" (v1.5 P1-2); this was the last one that lied. */}
        <p className="mt-2 text-sm opacity-70">
          {stats.arrived === 0
            ? dict.noCheckInsYet
            : filling
              ? `${dict.hallFillingUp} · ${countCheckins(stats.arrived, lang)}`
              : `${dict.checkinsStarted} · ${countCheckins(stats.arrived, lang)}`}
        </p>
      </div>
    </>
  );
}
