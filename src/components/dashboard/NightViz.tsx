"use client";

/**
 * NightViz — SaaS-grade data-viz from the dashboard's real stats:
 * RSVP donut (confirmed / awaiting / declined, centre = invited),
 * meal bars when meals exist. Colour is never the only encoding:
 * every segment carries a label + count, and an sr-only table
 * repeats the same numbers. No invented series, no fake trend.
 */
import { useLang } from "@/components/LanguageProvider";
import type { DashboardStats } from "./StatsSection";
import { donutSegments, mealBars, segmentDash } from "./night-viz";

const R = 52;
const SEG_STYLE: Record<string, string> = {
  confirmed: "var(--chrome-accent-solid)",
  pending: "var(--chrome-line-strong)",
  declined: "var(--ds-burgundy)",
};

export default function NightViz({ stats }: { stats: DashboardStats }) {
  const { dict } = useLang();
  const parts = [
    { key: "confirmed", label: dict.confirmed, value: stats.confirmed },
    { key: "pending", label: dict.pending, value: stats.pending },
    { key: "declined", label: dict.declined, value: stats.declined },
  ];
  const segs = donutSegments(parts);
  const meals = mealBars(stats.meals);
  if (stats.invited === 0) return null;
  return (
    <section className="card-admin night-viz" aria-label={dict.nightVizTitle}>
      <div className="night-viz-grid">
        <div className="night-viz-donut">
          <svg viewBox="0 0 128 128" role="img"
            aria-label={`${dict.invited}: ${stats.invited}. ${parts.map((p) => `${p.label}: ${p.value}`).join(". ")}`}>
            <circle cx="64" cy="64" r={R} fill="none" strokeWidth="14"
              style={{ stroke: "var(--chrome-line)" }} />
            {segs.map((s) => {
              const d = segmentDash(s, R);
              return (
                <circle key={s.key} cx="64" cy="64" r={R} fill="none" strokeWidth="14"
                  strokeDasharray={d.dash} strokeDashoffset={d.offset}
                  transform="rotate(-90 64 64)" className="night-viz-seg"
                  style={{ stroke: SEG_STYLE[s.key] }} />
              );
            })}
            <text x="64" y="62" textAnchor="middle" className="night-viz-centre">
              {stats.invited}
            </text>
            <text x="64" y="80" textAnchor="middle" className="night-viz-centre-label">
              {dict.invited}
            </text>
          </svg>
          <ul className="night-viz-legend">
            {parts.map((p) => (
              <li key={p.key}>
                <span aria-hidden className="night-viz-dot" style={{ background: SEG_STYLE[p.key] }} />
                <span>{p.label}</span>
                <strong className="tabular-nums" dir="ltr">{p.value}</strong>
              </li>
            ))}
          </ul>
        </div>
        {meals.length > 0 && (
          <div className="night-viz-meals">
            <p className="eyebrow chrome-ink-2">{dict.nightVizMeals}</p>
            <ul>
              {meals.map((m) => (
                <li key={m.name}>
                  <span className="night-viz-meal-name"><bdi>{m.name}</bdi></span>
                  <span className="night-viz-bar" aria-hidden>
                    <i style={{ width: `${m.pct}%` }} />
                  </span>
                  <strong className="tabular-nums" dir="ltr">{m.count}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>{dict.nightVizTitle}</caption>
        <tbody>
          {parts.map((p) => (
            <tr key={p.key}><th scope="row">{p.label}</th><td>{p.value}</td></tr>
          ))}
          {meals.map((m) => (
            <tr key={m.name}><th scope="row">{m.name}</th><td>{m.count}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
