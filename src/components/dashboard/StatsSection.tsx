"use client";

/** Stat cards + the "hall is filling up" attendance bar (dashboard). */
import { useLang } from "@/components/LanguageProvider";
import type { VenueTheme } from "@/lib/types";

export interface DashboardStats {
  invited: number;
  confirmed: number;
  declined: number;
  pending: number;
  arrived: number;
  meals: Record<string, number>;
  attendancePct: number;
}

function StatCard({
  label,
  value,
  accent,
  theme,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
  theme: VenueTheme;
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
  const { dict } = useLang();
  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={dict.invited} value={stats.invited} theme={theme} />
        <StatCard label={dict.confirmed} value={stats.confirmed} accent theme={theme} />
        <StatCard label={dict.declined} value={stats.declined} theme={theme} />
        <StatCard label={dict.pending} value={stats.pending} theme={theme} />
      </div>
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
            : `${dict.hallFillingUp} · ${stats.arrived} ${dict.checkIn.toLowerCase()}`}
        </p>
      </div>
    </>
  );
}
